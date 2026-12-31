import express from "express";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import { getEmailProvider, VERSION } from "@mikkelscheike/email-provider-links";
import * as simpleIcons from "simple-icons";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PUBLIC_DIR = path.join(__dirname, "public");
const MAX_EMAIL_LENGTH = 254;
const DEFAULT_LOOKUP_TIMEOUT_MS = 5000;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 20;
const GENERIC_LOOKUP_ERROR = "Please check the email address and try again.";

const ICON_ALLOWLIST = new Set([
  "gmail",
  "google",
  "outlook",
  "microsoft",
  "protonmail",
  "icloud",
  "apple",
  "tutanota",
  "tuta",
  "zoho",
  "gmx",
  "simplelogin",
  "firefox",
  "duckduckgo",
  "cloudflare",
]);

const SIMPLE_ICON_MAP = {
  gmail: "siGmail",
  google: "siGoogle",
  protonmail: "siProtonmail",
  icloud: "siIcloud",
  apple: "siApple",
  tutanota: "siTuta",
  tuta: "siTuta",
  zoho: "siZoho",
  gmx: "siGmx",
  simplelogin: "siSimplelogin",
  firefox: "siFirefox",
  duckduckgo: "siDuckduckgo",
  cloudflare: "siCloudflare",
};

const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: https://img.shields.io https://badge.socket.dev",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

function applySecurityHeaders(req, res, next) {
  res.setHeader("Content-Security-Policy", CONTENT_SECURITY_POLICY);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  res.setHeader(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=()",
  );
  next();
}

function createRateLimiter({
  windowMs = RATE_LIMIT_WINDOW_MS,
  max = RATE_LIMIT_MAX,
} = {}) {
  const hits = new Map();

  function prune(now) {
    for (const [key, entry] of hits) {
      if (now - entry.start >= windowMs) {
        hits.delete(key);
      }
    }
  }

  return function rateLimit(req, res, next) {
    const now = Date.now();
    if (hits.size > 1000) {
      prune(now);
    }

    const key = req.ip || req.socket.remoteAddress || "unknown";
    let entry = hits.get(key);
    if (!entry || now - entry.start >= windowMs) {
      entry = { start: now, count: 0 };
      hits.set(key, entry);
    }

    entry.count += 1;
    if (entry.count > max) {
      res.setHeader("Retry-After", String(Math.ceil(windowMs / 1000)));
      return res.status(429).json({ error: "Too many requests" });
    }

    next();
  };
}

function readEmail(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return null;
  }
  if (typeof body.email !== "string") {
    return null;
  }

  const email = body.email.trim();
  if (!email || email.length > MAX_EMAIL_LENGTH) {
    return null;
  }

  return email;
}

function toPublicProvider(provider) {
  if (!provider || typeof provider !== "object") {
    return null;
  }

  return {
    companyProvider:
      typeof provider.companyProvider === "string"
        ? provider.companyProvider
        : "",
    loginUrl: typeof provider.loginUrl === "string" ? provider.loginUrl : null,
    type: typeof provider.type === "string" ? provider.type : undefined,
  };
}

function toPublicResult(result) {
  if (!result || typeof result !== "object") {
    return { provider: null };
  }

  const publicResult = {
    provider: toPublicProvider(result.provider),
    email: typeof result.email === "string" ? result.email : undefined,
    detectionMethod:
      typeof result.detectionMethod === "string"
        ? result.detectionMethod
        : undefined,
  };

  if (typeof result.proxyService === "string") {
    publicResult.proxyService = result.proxyService;
  }

  if (result.error && typeof result.error === "object") {
    publicResult.error = {
      type:
        typeof result.error.type === "string" ? result.error.type : "LOOKUP_FAILED",
      message: GENERIC_LOOKUP_ERROR,
    };
  }

  return publicResult;
}

function sendSvg(res, svg) {
  res.setHeader("Content-Type", "image/svg+xml");
  res.setHeader("Cache-Control", "public, max-age=86400");
  res.send(svg);
}

export function createApp(options = {}) {
  const app = express();
  const rateLimit = createRateLimiter({
    windowMs: options.rateLimitWindowMs,
    max: options.rateLimitMax,
  });

  app.disable("x-powered-by");

  if (process.env.NODE_ENV === "production" || process.env.RENDER) {
    app.set("trust proxy", 1);
  }

  app.use(applySecurityHeaders);
  app.use(express.json({ limit: "4kb", strict: true }));

  app.post("/api/detect-provider", rateLimit, async (req, res) => {
    const email = readEmail(req.body);
    if (!email) {
      return res.status(400).json({ error: "Invalid request" });
    }

    try {
      const startTime = Date.now();
      const result = await getEmailProvider(email, {
        timeout: DEFAULT_LOOKUP_TIMEOUT_MS,
      });
      const detectionTime = Date.now() - startTime;

      console.log(`Detection complete in ${detectionTime}ms`);

      res.json({
        ...toPublicResult(result),
        _meta: {
          detectionTime: `${detectionTime}ms`,
          timestamp: new Date().toISOString(),
          libraryVersion: VERSION,
        },
      });
    } catch {
      console.error("Detection failed");
      res.status(500).json({ error: "Failed to detect email provider" });
    }
  });

  app.get("/api/icon/:iconName", (req, res) => {
    try {
      const iconName =
        typeof req.params.iconName === "string"
          ? req.params.iconName.toLowerCase()
          : "";

      if (!ICON_ALLOWLIST.has(iconName)) {
        return res.status(404).json({ error: "Icon not found" });
      }

      if (iconName === "outlook" || iconName === "microsoft") {
        const customSvgPath = path.join(__dirname, "microsoftoutlook.svg");
        if (fs.existsSync(customSvgPath)) {
          sendSvg(res, fs.readFileSync(customSvgPath, "utf8"));
          return;
        }
      }

      const iconKey = SIMPLE_ICON_MAP[iconName];
      if (iconKey && simpleIcons[iconKey]) {
        sendSvg(res, simpleIcons[iconKey].svg);
        return;
      }

      res.status(404).json({ error: "Icon not found" });
    } catch {
      console.error("Failed to serve icon");
      res.status(500).json({ error: "Failed to serve icon" });
    }
  });

  app.get("/api/health", (req, res) => {
    res.json({
      status: "healthy",
      service: "email-provider-link-demo",
      timestamp: new Date().toISOString(),
    });
  });

  app.use(
    express.static(PUBLIC_DIR, {
      index: "index.html",
      dotfiles: "deny",
      fallthrough: true,
      redirect: false,
    }),
  );

  app.use((req, res) => {
    res.status(404).json({ error: "Not found" });
  });

  app.use((err, req, res, next) => {
    if (res.headersSent) {
      return next(err);
    }
    if (err instanceof SyntaxError || err.type === "entity.parse.failed") {
      return res.status(400).json({ error: "Invalid request" });
    }
    if (err.type === "entity.too.large") {
      return res.status(413).json({ error: "Invalid request" });
    }
    console.error("Request failed");
    res.status(500).json({ error: "Request failed" });
  });

  return app;
}

const startedByTestRunner = Boolean(process.env.NODE_TEST_CONTEXT);

if (!startedByTestRunner) {
  const PORT = process.env.PORT || 3000;
  const app = createApp();
  app.listen(PORT, () => {
    console.log(
      `Email Provider Links Demo Server running at http://localhost:${PORT}`,
    );
    console.log("Using @mikkelscheike/email-provider-links library");
    console.log(`API endpoint: http://localhost:${PORT}/api/detect-provider`);
  });
}
