function copyInstallCommand() {
  const command = "npm install @mikkelscheike/email-provider-links";

  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard
      .writeText(command)
      .then(() => {
        showCopyFeedback();
      })
      .catch(() => {
        fallbackCopy(command);
      });
  } else {
    fallbackCopy(command);
  }
}

function fallbackCopy(text) {
  const textArea = document.createElement("textarea");
  textArea.value = text;
  textArea.style.position = "fixed";
  textArea.style.left = "-999999px";
  textArea.style.top = "-999999px";
  document.body.appendChild(textArea);
  textArea.focus();
  textArea.select();

  try {
    document.execCommand("copy");
    showCopyFeedback();
  } catch {
    // Clipboard copy is optional on this page.
  }

  document.body.removeChild(textArea);
}

function showCopyFeedback() {
  const copyText = document.querySelector(".copy-text");
  const copyIcon = document.querySelector(".copy-icon");

  if (copyText && copyIcon) {
    const originalText = copyText.textContent;
    const originalIcon = copyIcon.textContent;

    copyText.textContent = "Copied!";
    copyIcon.textContent = "✅";

    setTimeout(() => {
      copyText.textContent = originalText;
      copyIcon.textContent = originalIcon;
    }, 2000);
  }
}

const installCommand = document.getElementById("installCommand");
if (installCommand) {
  installCommand.addEventListener("click", copyInstallCommand);
}
