// Realistic (fake) "forgot password" flow.
// Nothing here is persisted anywhere — we only call the existing
// /api/detect-provider endpoint so the "Go to inbox" button is real.

(() => {
  const form = document.getElementById("resetFlowForm");
  const btn = document.getElementById("resetFlowBtn");
  const errorBox = document.getElementById("resetError");
  const stepRequest = document.getElementById("stepRequest");
  const stepCheckInbox = document.getElementById("stepCheckInbox");

  if (!form) return;

  // Escape user-provided text before it goes into innerHTML.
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

  function setLoading(isLoading) {
    btn.disabled = isLoading;
    btn.classList.toggle("loading", isLoading);
  }

  function showError(message) {
    errorBox.textContent = message || "";
  }

  function isValidEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && !email.includes("..");
  }

  function getLoginUrl(result) {
    if (!result) return null;
    if (result.provider && result.provider.loginUrl)
      return result.provider.loginUrl;
    if (result.loginUrl) return result.loginUrl;
    return null;
  }

  function getProviderLogo(provider, size = 36) {
    if (!provider) return `<div class="provider-icon fallback">📧</div>`;
    const iconMap = {
      Gmail: "gmail",
      "Google Workspace": "google",
      "Microsoft Outlook": "outlook",
      "Microsoft 365": "microsoft",
      ProtonMail: "protonmail",
      "iCloud Mail": "icloud",
    };
    const iconName = iconMap[provider.companyProvider];
    if (iconName) {
      return `<img src="/api/icon/${iconName}" alt="${escapeHtml(provider.companyProvider)}" class="provider-icon svg" width="${size}" height="${size}">`;
    }
    const emoji = provider.companyProvider.includes("Amazon")
      ? "📦"
      : provider.companyProvider.includes("Apple")
        ? "🍎"
        : "📧";
    return `<div class="provider-icon fallback">${emoji}</div>`;
  }

  function renderCheckInboxStep(email, result) {
    const provider =
      result &&
      (result.provider ||
        (result.proxyService
          ? { companyProvider: result.proxyService }
          : null));
    const loginUrl = isHttpsUrl(getLoginUrl(result)) ? getLoginUrl(result) : null;
    const providerName = provider ? provider.companyProvider : null;
    const logo = getProviderLogo(provider, 36);
    const safeEmail = escapeHtml(email);

    // Real-world password reset flows intentionally don't confirm whether
    // an account exists, so we keep that same neutral wording here too.
    stepCheckInbox.innerHTML = `
      <div class="results-card">
        <div class="results-header">
          <div class="results-icon">${logo}</div>
          <div class="results-title">
            <h3>${loginUrl ? "Check your inbox" : "Check your email"}</h3>
            <p>If an account exists for <strong>${safeEmail}</strong>, we sent a reset link.</p>
          </div>
        </div>
        ${
          loginUrl
            ? `<button type="button" class="inbox-button" id="goToInboxBtn">Go to your ${escapeHtml(providerName)} inbox →</button>`
            : ""
        }
        <div class="auth-secondary-actions">
          <button type="button" class="link-btn" id="useDifferentEmailBtn">Try a different email</button>
        </div>
      </div>
    `;

    const goToInboxBtn = document.getElementById("goToInboxBtn");
    if (goToInboxBtn) {
      goToInboxBtn.addEventListener("click", () => {
        openIsolatedPage(loginUrl);
      });
    }

    document
      .getElementById("useDifferentEmailBtn")
      .addEventListener("click", () => {
        stepCheckInbox.hidden = true;
        stepRequest.hidden = false;
        showError("");
        document.getElementById("resetEmail").focus();
      });

    stepRequest.hidden = true;
    stepCheckInbox.hidden = false;
    stepCheckInbox.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    showError("");

    const email = document.getElementById("resetEmail").value.trim();

    if (!isValidEmail(email))
      return showError("Please enter a valid email address.");

    setLoading(true);

    let result = null;
    try {
      const response = await fetch("/api/detect-provider", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      result = await response.json();
    } catch (err) {
      console.error("Error calling provider detection API:", err);
      result = null;
    }

    setLoading(false);
    renderCheckInboxStep(email, result);
  });
})();
