import assert from "node:assert/strict";
import { createServer } from "node:http";
import { after, before, describe, it } from "node:test";
import { createApp } from "../server.js";

function listen(app) {
  const server = createServer(app);
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({
        server,
        url: `http://127.0.0.1:${port}`,
      });
    });
  });
}

async function withServer(app, fn) {
  const { server, url } = await listen(app);
  try {
    await fn(url);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
}

describe("demo server", () => {
  let url;
  let server;

  before(async () => {
    ({ server, url } = await listen(createApp({ rateLimitMax: 100 })));
  });

  after(async () => {
    await new Promise((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it("serves the demo page and public assets", async () => {
    const page = await fetch(`${url}/`);
    assert.equal(page.status, 200);
    assert.match(page.headers.get("content-type") || "", /html/);
    assert.match(await page.text(), /Email Provider Links Demo/);

    const css = await fetch(`${url}/styles.css`);
    assert.equal(css.status, 200);

    const script = await fetch(`${url}/script-api.js`);
    assert.equal(script.status, 200);
  });

  it("sets basic security headers", async () => {
    const response = await fetch(`${url}/`);
    const csp = response.headers.get("content-security-policy") || "";
    assert.match(csp, /default-src 'self'/);
    assert.match(csp, /script-src 'self'/);
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    assert.equal(response.headers.get("x-frame-options"), "DENY");
    assert.equal(response.headers.get("referrer-policy"), "no-referrer");
    assert.equal(
      response.headers.get("cross-origin-opener-policy"),
      "same-origin",
    );
  });

  it("does not serve repository or dependency files", async () => {
    const blocked = [
      "/server.js",
      "/index.js",
      "/package.json",
      "/package-lock.json",
      "/README.md",
      "/WARP.md",
      "/render.yaml",
      "/microsoftoutlook.svg",
      "/node_modules/express/package.json",
    ];

    for (const pathname of blocked) {
      const response = await fetch(`${url}${pathname}`);
      assert.equal(response.status, 404, pathname);
    }
  });

  it("looks up a known consumer address", async () => {
    const response = await fetch(`${url}/api/detect-provider`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "john@gmail.com" }),
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.provider.companyProvider, "Gmail");
    assert.equal(typeof result.provider.loginUrl, "string");
    assert.equal(result.provider.domains, undefined);
    assert.equal(result._meta.libraryVersion.startsWith("6."), true);
  });

  it("rejects non-string or oversized email values", async () => {
    const cases = [
      {},
      { email: 12 },
      { email: ["john@gmail.com"] },
      { email: "" },
      { email: "a".repeat(255) + "@example.com" },
    ];

    for (const body of cases) {
      const response = await fetch(`${url}/api/detect-provider`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      assert.equal(response.status, 400);
      assert.deepEqual(await response.json(), { error: "Invalid request" });
    }
  });

  it("ignores client-controlled lookup flags", async () => {
    const response = await fetch(`${url}/api/detect-provider`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "john@gmail.com",
        timeout: 1,
        extended: true,
        debug: true,
        collectDebugInfo: true,
      }),
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.provider.companyProvider, "Gmail");
    assert.equal(result.provider.domains, undefined);
    assert.equal(result.debug, undefined);
  });

  it("returns a generic lookup error without library details", async () => {
    const response = await fetch(`${url}/api/detect-provider`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "not-an-email" }),
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.error.message, "Please check the email address and try again.");
    assert.equal(JSON.stringify(result).includes("stack"), false);
  });

  it("serves only allowlisted icons", async () => {
    const gmail = await fetch(`${url}/api/icon/gmail`);
    assert.equal(gmail.status, 200);
    assert.match(gmail.headers.get("content-type") || "", /svg/);
    const svg = await gmail.text();
    assert.match(svg, /<svg/i);

    const unknown = await fetch(`${url}/api/icon/not-a-real-icon`);
    assert.equal(unknown.status, 404);

    const colored = await fetch(`${url}/api/icon/gmail?color=zzzzzz`);
    assert.equal(colored.status, 200);
    const coloredSvg = await colored.text();
    assert.equal(coloredSvg.includes("zzzzzz"), false);
  });
});

describe("detection rate limit", () => {
  it("returns 429 after the modest request cap", async () => {
    await withServer(createApp({ rateLimitMax: 2, rateLimitWindowMs: 60_000 }), async (url) => {
      const send = () =>
        fetch(`${url}/api/detect-provider`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: "john@gmail.com" }),
        });

      assert.equal((await send()).status, 200);
      assert.equal((await send()).status, 200);
      const limited = await send();
      assert.equal(limited.status, 429);
      assert.deepEqual(await limited.json(), { error: "Too many requests" });
    });
  });
});
