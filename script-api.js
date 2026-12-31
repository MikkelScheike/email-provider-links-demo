// Frontend JavaScript that calls the real API backend
// This now uses the actual @mikkelscheike/email-provider-links library via the server

// DOM elements
const emailInput = document.getElementById("email");
const signupForm = document.getElementById("signupForm");
const signupBtn = document.getElementById("signupBtn");
const resultsSection = document.getElementById("resultsSection");
const providerDetection = document.getElementById("providerDetection");
const modeToggle = document.getElementById("modeToggle");
const extendedToggle = document.getElementById("extendedToggle");
const debugSidebar = document.getElementById("debugSidebar");
const debugSidebarContent = document.getElementById("debugSidebarContent");
const debugSidebarClose = document.getElementById("debugSidebarClose");
const flowMenu = document.querySelector(".flow-menu");

if (signupForm) {
  signupForm.setAttribute("novalidate", "novalidate");
}

function escapeHtml(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isHttpsUrl(value) {
  if (typeof value !== "string" || !value) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch {
    return false;
  }
}

function openIsolatedPage(url) {
  if (!isHttpsUrl(url)) return;
  const opened = window.open(url, "_blank", "noopener,noreferrer");
  if (opened) {
    try {
      opened.opener = null;
    } catch {
      // The new page is already isolated by noopener.
    }
  }
}

// State
let currentDetectedProvider = null;
let lastApiDebug = null;
let behindTheScenesMode = false;
let extendedMode = false;
let modeToggleInitialized = false;
let extendedToggleInitialized = false;
let resultCache = {}; // Cache for results: { email: { standard: result, extended: result } }

function setMode(isBehindTheScenes) {
  behindTheScenesMode = Boolean(isBehindTheScenes);
  document.body.classList.toggle("mode-bts", behindTheScenesMode);
  try {
    localStorage.setItem("demoMode", behindTheScenesMode ? "bts" : "live");
  } catch {
    // ignore
  }

  // Disable/enable extended toggle based on behind the scenes mode
  if (extendedToggle) {
    extendedToggle.disabled = !behindTheScenesMode;
    const extendedSwitch = extendedToggle.closest(".mode-switch");
    if (extendedSwitch) {
      extendedSwitch.classList.toggle("disabled", !behindTheScenesMode);
    }
  }

  if (!behindTheScenesMode) {
    hideDebugSidebar();
  }

  if (currentDetectedProvider) {
    showInlineResults(emailInput.value.trim());
  }
}

function setExtendedMode(isExtended) {
  const wasExtended = extendedMode;
  extendedMode = Boolean(isExtended);
  document.body.classList.toggle("extended", extendedMode);

  try {
    localStorage.setItem("extendedMode", extendedMode ? "true" : "false");
  } catch {
    // ignore
  }

  // If we have a cached result for the current email with the new extended state, use it
  const email = emailInput.value.trim();
  if (email && resultCache[email]) {
    const cachedResult =
      resultCache[email][extendedMode ? "extended" : "standard"];
    if (cachedResult) {
      currentDetectedProvider = cachedResult.result;
      lastApiDebug = cachedResult.debug;
      showInlineResults(email);
      return;
    }
  }

  // If we have a result but it's for a different extended state, rerun the API call
  if (email && currentDetectedProvider && wasExtended !== extendedMode) {
    handleFormSubmit(new Event("submit"));
  } else if (currentDetectedProvider) {
    showInlineResults(email);
  }
}

function initExtendedToggle() {
  if (extendedToggleInitialized) return;
  extendedToggleInitialized = true;
  if (!extendedToggle) return;

  let stored = null;
  try {
    stored = localStorage.getItem("extendedMode");
  } catch {
    stored = null;
  }

  const initialIsExtended = stored === "true";
  extendedToggle.checked = initialIsExtended;
  extendedMode = initialIsExtended; // Set state before calling setExtendedMode
  setExtendedMode(initialIsExtended);

  extendedToggle.addEventListener("change", () => {
    setExtendedMode(extendedToggle.checked);
  });
}

function initModeToggle() {
  if (modeToggleInitialized) return;
  modeToggleInitialized = true;
  if (!modeToggle) return;

  let stored = null;
  try {
    stored = localStorage.getItem("demoMode");
  } catch {
    stored = null;
  }

  const initialIsBts = stored === "bts";
  modeToggle.checked = initialIsBts;
  setMode(initialIsBts);

  modeToggle.addEventListener("change", () => {
    setMode(modeToggle.checked);
  });
}

// Check if a provider is a proxy/alias service
function isProxyService(provider) {
  if (!provider || !provider.companyProvider) return false;
  const proxyServices = [
    "SimpleLogin",
    "AnonAddy",
    "Firefox Relay",
    "DuckDuckGo",
    "Hide My Email",
    "Relay",
    "Alias",
    "Cloudflare",
  ];
  return proxyServices.some((service) =>
    String(provider.companyProvider)
      .toLowerCase()
      .includes(service.toLowerCase()),
  );
}

// Get loginUrl from result - handles both extended and standard response formats
function getLoginUrl(result) {
  if (!result) return null;
  // Primary: loginUrl is under provider
  if (result.provider && result.provider.loginUrl)
    return result.provider.loginUrl;
  // Fallback: loginUrl is at top level (extended mode)
  if (result.loginUrl) return result.loginUrl;
  return null;
}

function getSafeLoginUrl(result) {
  const loginUrl = getLoginUrl(result);
  return isHttpsUrl(loginUrl) ? loginUrl : null;
}

// Get provider logo
function getProviderLogo(provider, size = 24) {
  if (!provider) return `<div class="provider-icon fallback">📧</div>`;

  const iconSize = Number(size) === 36 ? 36 : 24;
  const providerName =
    provider && typeof provider.companyProvider === "string"
      ? provider.companyProvider
      : "";

  // Common provider icons (served by our API)
  const iconMap = {
    Gmail: "gmail",
    "Google Workspace": "google",
    "Microsoft Outlook": "outlook",
    "Microsoft 365": "microsoft",
    ProtonMail: "protonmail",
    "iCloud Mail": "icloud",
  };

  const iconName = iconMap[providerName];
  if (iconName) {
    return `<img src="/api/icon/${iconName}" alt="${escapeHtml(providerName)}" class="provider-icon svg" width="${iconSize}" height="${iconSize}">`;
  }

  // Emoji fallback for other providers
  const emoji = providerName.includes("Amazon")
    ? "📦"
    : providerName.includes("Apple")
      ? "🍎"
      : "📧";
  return `<div class="provider-icon fallback">${emoji}</div>`;
}

// Call the API to detect email provider
async function getEmailProvider(email) {
  try {
    const response = await fetch("/api/detect-provider", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ email }),
    });

    if (!response.ok) {
      throw new Error("Lookup failed");
    }

    const result = await response.json();
    return result;
  } catch (error) {
    console.error("Error calling API");
    throw error;
  }
}

// Show provider detection UI
function showProviderDetection(
  type,
  provider = null,
  detectionMethod = null,
  meta = null,
) {
  let content = "";

  switch (type) {
    case "detecting":
      content = `
                <div class="provider-info detecting">
                    <div class="provider-logo">🔍</div>
                    <div class="provider-details">
                        <div class="provider-name">Detecting email provider...</div>
                        <div class="provider-subtitle">Using real DNS lookups</div>
                    </div>
                </div>
            `;
      break;

    case "detected":
      const logo = getProviderLogo(provider);
      const isBusinessEmail =
        detectionMethod && detectionMethod !== "domain_match";
      const isProxy = isProxyService(provider);
      const providerName = escapeHtml(
        provider && provider.companyProvider ? provider.companyProvider : "",
      );
      const safeMethod = escapeHtml(
        detectionMethod ? String(detectionMethod).replace("_", " ") : "",
      );

      let cssClass = "detected";
      if (isProxy) {
        cssClass = "detected proxy";
      } else if (isBusinessEmail) {
        cssClass = "detected business";
      }

      let subtitle = "Consumer email provider";
      if (isProxy) {
        subtitle = "Email alias/proxy service";
      } else if (isBusinessEmail) {
        subtitle = "Business email detected via " + safeMethod;
      }

      let methodDisplay = "";
      if (detectionMethod && detectionMethod !== "domain_match") {
        methodDisplay = `<div class="detection-method">${safeMethod}</div>`;
      }

      // Add timing info if available
      let timingInfo = "";
      if (meta && meta.detectionTime) {
        timingInfo = `<div class="detection-method">${escapeHtml(meta.detectionTime)}</div>`;
      }

      content = `
                <div class="provider-info ${cssClass}">
                    <div class="provider-logo">${logo}</div>
                    <div class="provider-details">
                        <div class="provider-name">${providerName}</div>
                        <div class="provider-subtitle">${subtitle}</div>
                    </div>
                    ${methodDisplay}
                    ${timingInfo}
                </div>
            `;
      break;

    case "not_found":
      content = `
                <div class="provider-info">
                    <div class="provider-logo">❓</div>
                    <div class="provider-details">
                        <div class="provider-name">Unknown provider</div>
                        <div class="provider-subtitle">Not found in library database</div>
                    </div>
                </div>
            `;
      break;

    case "error":
      content = `
                <div class="provider-info provider-info-error">
                    <div class="provider-logo">⚠️</div>
                    <div class="provider-details">
                        <div class="provider-name">Detection failed</div>
                        <div class="provider-subtitle">Network or server error</div>
                    </div>
                </div>
            `;
      break;
  }

  providerDetection.innerHTML = content;
}

// Clear provider detection
function clearProviderDetection() {
  providerDetection.innerHTML = "";
  currentDetectedProvider = null;
}

// Clear provider detection UI only (preserve data state)
function clearProviderDetectionUI() {
  providerDetection.innerHTML = "";
  // Don't clear currentDetectedProvider - we need it for results
}

// Clear results section
function clearResults() {
  resultsSection.innerHTML = "";
  hideDebugSidebar();
}

// Show the "Behind the scenes" raw request/response panel in the
// independently-scrollable sidebar instead of inline in the results card.
function showDebugSidebar(html) {
  if (!debugSidebar || !debugSidebarContent) return;
  debugSidebarContent.innerHTML = html;
  debugSidebar.hidden = false;
  document.body.classList.add("has-debug-sidebar");
}

function hideDebugSidebar() {
  if (!debugSidebar || !debugSidebarContent) return;
  debugSidebar.hidden = true;
  debugSidebarContent.innerHTML = "";
  document.body.classList.remove("has-debug-sidebar");
}

if (debugSidebarClose) {
  debugSidebarClose.addEventListener("click", () => {
    if (modeToggle) modeToggle.checked = false;
    setMode(false);
  });
}

// Close the "More demos" dropdown when clicking outside of it
if (flowMenu) {
  document.addEventListener("click", (event) => {
    if (flowMenu.open && !flowMenu.contains(event.target)) {
      flowMenu.open = false;
    }
  });
}

// Button state management
function disableSubmitButton(text = "See result") {
  signupBtn.disabled = true;
  signupBtn.style.opacity = "0.6";
  signupBtn.style.cursor = "not-allowed";
  signupBtn.querySelector(".btn-text").textContent = text;
}

function enableSubmitButton(text = "See result") {
  signupBtn.disabled = false;
  signupBtn.style.opacity = "1";
  signupBtn.style.cursor = "pointer";
  signupBtn.querySelector(".btn-text").textContent = text;
}

function isValidEmailForDemo(email) {
  if (!email) return false;

  if (emailInput && typeof emailInput.checkValidity === "function") {
    if (!emailInput.checkValidity()) return false;
  } else {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) return false;
  }

  if (email.includes("..")) return false;

  const parts = email.split("@");
  if (parts.length !== 2) return false;
  const local = parts[0];
  const domain = parts[1];

  if (!local || !domain) return false;
  if (local.startsWith(".") || local.endsWith(".")) return false;
  if (domain.startsWith(".") || domain.endsWith(".")) return false;

  // Require at least one period in the domain part (for TLD)
  if (!domain.includes(".")) return false;

  return true;
}

// Handle email input changes
function handleEmailChange() {
  const email = emailInput.value.trim();

  if (!isValidEmailForDemo(email)) {
    disableSubmitButton("Enter a valid email");
    clearResults();
    return;
  }

  enableSubmitButton();
  clearResults();
}

function showLookupError() {
  resultsSection.innerHTML = `
            <div class="results-card error">
                <h3>Error:</h3>
                <p>Failed to fetch email details.</p>
            </div>
        `;
}

// Handle form submission
async function handleFormSubmit(event) {
  event.preventDefault();

  const email = emailInput.value.trim();
  if (!email) return;

  if (!isValidEmailForDemo(email)) {
    signupBtn.classList.remove("loading");
    clearProviderDetection();
    clearResults();
    providerDetection.innerHTML = `
            <div class="provider-info provider-info-warning">
                <div class="provider-logo">✉️</div>
                <div class="provider-details">
                    <div class="provider-name">Invalid email address</div>
                    <div class="provider-subtitle">Please check the formatting and try again</div>
                </div>
            </div>
        `;
    return;
  }

  // Clear any existing results first
  clearProviderDetection();
  clearResults();

  // Show loading state
  signupBtn.classList.add("loading");

  // Check cache first
  const cacheKey = extendedMode ? "extended" : "standard";
  if (resultCache[email] && resultCache[email][cacheKey]) {
    const cached = resultCache[email][cacheKey];
    currentDetectedProvider = cached.result;
    lastApiDebug = cached.debug;
    showInlineResults(email);
    signupBtn.classList.remove("loading");
    return;
  }

  // Call the API to get the email details
  try {
    const requestBody = { email };
    const start = performance.now();
    const response = await fetch("/api/detect-provider", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(requestBody),
    });

    const durationMs = Math.round(performance.now() - start);
    const responseText = await response.text();
    let result = null;
    try {
      result = responseText ? JSON.parse(responseText) : null;
    } catch {
      result = null;
    }

    lastApiDebug = {
      url: "/api/detect-provider",
      method: "POST",
      requestBody,
      status: response.status,
      ok: response.ok,
      durationMs,
      responseText,
    };

    if (!response.ok) {
      showLookupError();
      signupBtn.classList.remove("loading");
      return;
    }

    // Cache the result
    if (!resultCache[email]) {
      resultCache[email] = {};
    }
    resultCache[email][cacheKey] = {
      result: result,
      debug: lastApiDebug,
    };

    currentDetectedProvider = result;

    // Show the nice formatted results
    showInlineResults(email);
  } catch (error) {
    lastApiDebug = {
      url: "/api/detect-provider",
      method: "POST",
      requestBody: { email },
      status: null,
      ok: false,
      durationMs: null,
      responseText: null,
      error: "Lookup failed",
    };
    showLookupError();
  }

  // Hide loading state
  signupBtn.classList.remove("loading");
}

// Show inline results in the provider detection area
function showInlineResults(email) {
  // Add smooth transition by fading out current content first
  providerDetection.style.opacity = "0.5";

  // Small delay to allow fade effect, then update content
  setTimeout(() => {
    let content = "";
    const safeEmail = escapeHtml(email);

    if (
      currentDetectedProvider &&
      (currentDetectedProvider.provider || currentDetectedProvider.proxyService)
    ) {
      const provider = currentDetectedProvider.provider || {
        companyProvider: currentDetectedProvider.proxyService,
      };
      const logo = getProviderLogo(provider, 36);
      const isBusinessEmail =
        currentDetectedProvider.detectionMethod &&
        currentDetectedProvider.detectionMethod !== "domain_match";
      const isProxy = isProxyService(provider);
      const providerName = escapeHtml(
        provider && provider.companyProvider ? provider.companyProvider : "",
      );
      const detectionMethod = escapeHtml(
        currentDetectedProvider.detectionMethod || "domain_match",
      );
      const loginUrl = getSafeLoginUrl(currentDetectedProvider);
      const safeLoginUrl = loginUrl ? escapeHtml(loginUrl) : "Not available";
      const detectionTime =
        currentDetectedProvider._meta &&
        currentDetectedProvider._meta.detectionTime
          ? escapeHtml(currentDetectedProvider._meta.detectionTime)
          : "";
      const libraryVersion =
        currentDetectedProvider._meta &&
        currentDetectedProvider._meta.libraryVersion
          ? escapeHtml(currentDetectedProvider._meta.libraryVersion)
          : "n/a";

      let cardClass = "";
      if (isProxy) {
        cardClass = "proxy";
      } else if (isBusinessEmail) {
        cardClass = "business";
      }

      content = `
            <div class="results-card ${cardClass}">
                <div class="results-header">
                    <div class="results-icon">${logo}</div>
                    <div class="results-title">
                        <h3>Found Your Email Provider</h3>
                        <p>Email provider detected: ${providerName}</p>
                    </div>
                </div>
                <div class="results-content">
                    ${
                      isProxy
                        ? `
                        <p>Your email <strong>${safeEmail}</strong> uses <strong>${providerName}</strong> - an email alias/proxy service that protects your privacy.</p>
                        <div class="proxy-notice">
                            <div class="proxy-icon">🛡️</div>
                            <div class="proxy-text">
                                <strong>Privacy Protection Detected:</strong> This service forwards emails to your real inbox while keeping your actual email address private.
                            </div>
                        </div>
                    `
                        : `
                        <p>Your email <strong>${safeEmail}</strong> is hosted with <strong>${providerName}</strong>.</p>
                    `
                    }
                    ${
                      behindTheScenesMode
                        ? `
                        <div class="detection-details">
                            <h4>Detection Details:</h4>
                            <div class="detection-summary">
                                <div class="detail-row">
                                    <span class="detail-label">Provider:</span>
                                    <span class="detail-value">${providerName}</span>
                                </div>
                                <div class="detail-row">
                                    <span class="detail-label">Detection Method:</span>
                                    <span class="detail-value">${detectionMethod}</span>
                                </div>
                                <div class="detail-row">
                                    <span class="detail-label">Login URL:</span>
                                    <span class="detail-value">${safeLoginUrl}</span>
                                </div>
                                ${
                                  currentDetectedProvider._meta
                                    ? `
                                    <div class="detail-row">
                                        <span class="detail-label">Detection Time:</span>
                                        <span class="detail-value">${detectionTime}</span>
                                    </div>
                                    <div class="detail-row">
                                        <span class="detail-label">Library Version:</span>
                                        <span class="detail-value">${libraryVersion}</span>
                                    </div>
                                `
                                    : ""
                                }
                            </div>
                        </div>
                    `
                        : ""
                    }
                </div>
                ${
                  loginUrl
                    ? `
<button type="button" class="inbox-button">
                        Go to your ${providerName} inbox →
                    </button>
                `
                    : `
                    <p class="inbox-fallback">Check your email</p>
                `
                }
            </div>
        `;
    } else {
      // Check if there's an error in the response
      const hasError = currentDetectedProvider && currentDetectedProvider.error;
      const errorType = hasError
        ? escapeHtml(currentDetectedProvider.error.type || "Error")
        : null;
      const errorMessage = hasError
        ? escapeHtml(
            currentDetectedProvider.error.message || "Invalid email address",
          )
        : null;

      // Show error message if there's an error, otherwise show unknown provider
      if (hasError) {
        content = `
                <div class="results-card unknown">
                    <div class="results-header">
                        <div class="results-icon">⚠️</div>
                        <div class="results-title">
                            <h3>Email Validation Error</h3>
                            <p>${errorType || "Error"}</p>
                        </div>
                    </div>
                    <div class="results-content">
                        <p><strong>${errorMessage || "Invalid email address"}</strong></p>
                        <p class="inbox-fallback">Please check your email address and try again.</p>
                    </div>
                    <button class="inbox-button disabled" disabled>
                        Invalid email address
                    </button>
                </div>
            `;
      } else {
        content = `
                <div class="results-card unknown">
                    <div class="results-header">
                        <div class="results-icon">❓</div>
                        <div class="results-title">
                            <h3>Found Your Email Provider</h3>
                            <p>Email provider: Unknown</p>
                        </div>
                    </div>
                    <div class="results-content">
                        <p>Your email <strong>${safeEmail}</strong> is from an unknown provider, but we'll still send the verification email!</p>
                    </div>
                    <p class="inbox-fallback">Check your email</p>
                </div>
            `;
      }
    }

    // Update the "Behind the scenes" sidebar (independent of the card
    // content above) so raw request/response JSON can be scrolled on its
    // own, for both standard and extended mode.
    if (behindTheScenesMode && lastApiDebug) {
      const debugRequest = escapeHtml(
        JSON.stringify(
          {
            url: lastApiDebug.url,
            method: lastApiDebug.method,
            status: lastApiDebug.status,
            ok: lastApiDebug.ok,
            durationMs: lastApiDebug.durationMs,
            requestBody: lastApiDebug.requestBody,
          },
          null,
          2,
        ),
      );
      const debugResponse = escapeHtml(
        JSON.stringify(
          currentDetectedProvider || { provider: null, email, loginUrl: null },
          null,
          2,
        ),
      );

      showDebugSidebar(`
        <div class="debug-grid">
          <div class="debug-item">
            <div class="debug-label">Request</div>
            <pre class="debug-pre">${debugRequest}</pre>
          </div>
          <div class="debug-item">
            <div class="debug-label">Raw response</div>
            <pre class="debug-pre">${debugResponse}</pre>
          </div>
        </div>
      `);
    } else {
      hideDebugSidebar();
    }

    providerDetection.innerHTML = content;

    const inboxButton = providerDetection.querySelector(
      ".inbox-button:not([disabled])",
    );
    if (inboxButton) {
      inboxButton.addEventListener("click", openEmailInbox);
    }

    // Restore opacity after content update
    providerDetection.style.opacity = "1";

    // No need to scroll since it's in the same place as the detection bar
  }, 150); // Small delay for smooth transition
}

// Open email inbox
function openEmailInbox(event) {
  // Prevent form submission
  event.preventDefault();
  event.stopPropagation();

  const loginUrl = getSafeLoginUrl(currentDetectedProvider);
  if (loginUrl) {
    openIsolatedPage(loginUrl);
  }
}

// Clear form on page load
function clearFormOnLoad() {
  initModeToggle();
  initExtendedToggle();
  // Set initial disabled state for extended toggle based on behind the scenes mode
  if (extendedToggle) {
    extendedToggle.disabled = !behindTheScenesMode;
    const extendedSwitch = extendedToggle.closest(".mode-switch");
    if (extendedSwitch) {
      extendedSwitch.classList.toggle("disabled", !behindTheScenesMode);
    }
  }
  emailInput.value = "";
  clearProviderDetection();
  clearResults();
  enableSubmitButton();
  // Auto-focus the email field for immediate typing
  emailInput.focus();
}

// Event listeners
emailInput.addEventListener("input", handleEmailChange);
signupForm.addEventListener("submit", handleFormSubmit);

// Clear form when page loads
window.addEventListener("load", clearFormOnLoad);

// Also clear on DOMContentLoaded as backup
document.addEventListener("DOMContentLoaded", clearFormOnLoad);

// Demo: Add some example emails for testing
console.log("Email Provider Links Demo loaded with REAL library API!");
console.log("Backend server is using @mikkelscheike/email-provider-links");
console.log("Try these emails to see different providers:");
console.log("- john@gmail.com (Gmail)");
console.log("- jane@outlook.com (Microsoft Outlook)");
console.log("- user@yahoo.com (Yahoo Mail)");
console.log("- test@protonmail.com (ProtonMail)");
console.log(
  "- business@yourcompany.com (Business domain - will detect via DNS)",
);
