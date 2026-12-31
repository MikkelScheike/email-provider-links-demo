// Realistic (fake) signup flow.
// Nothing here is persisted anywhere — we only call the existing
// /api/detect-provider endpoint so the "Go to inbox" button is real.

(() => {
  const form = document.getElementById("signupFlowForm");
  const btn = document.getElementById("signupFlowBtn");
  const errorBox = document.getElementById("signupError");
  const stepAccount = document.getElementById("stepAccount");
  const stepVerify = document.getElementById("stepVerify");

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

  // Password show/hide toggles
  document.querySelectorAll(".password-toggle").forEach((toggle) => {
    toggle.addEventListener("click", () => {
      const target = document.getElementById(toggle.dataset.target);
      if (!target) return;
      const willShow = target.type === "password";
      target.type = willShow ? "text" : "password";
      toggle.textContent = willShow ? "🙈" : "👁️";
      toggle.setAttribute(
        "aria-label",
        willShow ? "Hide password" : "Show password",
      );
    });
  });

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

  // Same shape as the helpers in script-api.js, kept local so this page
  // has no dependency on the interactive demo's internal state.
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

  function renderVerifyStep(email, result) {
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

    stepVerify.innerHTML = `
      <div class="results-card">
        <div class="results-header">
          <div class="results-icon">${logo}</div>
          <div class="results-title">
            <h3>${loginUrl ? "Check your inbox" : "Check your email"}</h3>
            <p>We sent a verification link to <strong>${safeEmail}</strong></p>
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
        stepVerify.hidden = true;
        stepAccount.hidden = false;
        showError("");
        document.getElementById("signupEmail").focus();
      });

    stepAccount.hidden = true;
    stepVerify.hidden = false;
    stepVerify.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    showError("");

    const email = document.getElementById("signupEmail").value.trim();
    const password = document.getElementById("signupPassword").value;
    const confirmPassword = document.getElementById("confirmPassword").value;
    const agreed = document.getElementById("agreeTerms").checked;

    if (!isValidEmail(email))
      return showError("Please enter a valid email address.");
    if (password.length < 8)
      return showError("Password must be at least 8 characters.");
    if (password !== confirmPassword)
      return showError("Passwords do not match.");
    if (!agreed)
      return showError("Please agree to the Terms of Service to continue.");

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
    renderVerifyStep(email, result);
  });
})();
