function detectPlatform() {
  const host = window.location.hostname;
  if (host.includes("chatgpt.com") || host.includes("chat.openai.com")) {
    return "ChatGPT";
  }
  if (host.includes("claude.ai")) {
    return "Claude";
  }
  return "Unknown";
}

function captureConversation() {
  const platform = detectPlatform();
  let messages = [];

  if (platform === "ChatGPT") {
    const nodes = document.querySelectorAll("[data-message-author-role]");
    nodes.forEach((el) => {
      const role = el.getAttribute("data-message-author-role") || "unknown";
      const text = (el.innerText || "").trim();
      if (text) messages.push(`${role}: ${text}`);
    });
  } else if (platform === "Claude") {
    const nodes = document.querySelectorAll(
      '[data-testid="user-message"], .font-claude-message, [data-is-streaming]'
    );
    nodes.forEach((el) => {
      const text = (el.innerText || "").trim();
      if (text) messages.push(text);
    });
  }

  if (messages.length === 0) {
    const main = document.querySelector("main") || document.body;
    const fallbackText = (main.innerText || "").trim();
    if (fallbackText) {
      messages.push(fallbackText.slice(0, 8000));
    }
  }

  return {
    platform,
    text: messages.join("\n\n"),
    count: messages.length,
  };
}

function injectContext(contextText) {
  const platform = detectPlatform();
  let inputEl = null;

  if (platform === "ChatGPT") {
    inputEl =
      document.querySelector("#prompt-textarea") ||
      document.querySelector('textarea[data-id="root"]') ||
      document.querySelector('[contenteditable="true"]');
  } else if (platform === "Claude") {
    inputEl =
      document.querySelector('div[contenteditable="true"].ProseMirror') ||
      document.querySelector('[contenteditable="true"]');
  }

  if (!inputEl) {
    return { ok: false, error: "Prompt input not found. Use Copy Context fallback." };
  }

  inputEl.focus();
  if (inputEl.tagName === "TEXTAREA" || inputEl.tagName === "INPUT") {
    inputEl.value = contextText;
    inputEl.dispatchEvent(new Event("input", { bubbles: true }));
  } else {
    inputEl.innerText = contextText;
    inputEl.dispatchEvent(new InputEvent("input", { bubbles: true }));
  }
  // Never auto-submit
  return { ok: true };
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.type === "GET_PLATFORM") {
    sendResponse({ platform: detectPlatform() });
  } else if (msg.type === "CAPTURE_CONVERSATION") {
    sendResponse(captureConversation());
  } else if (msg.type === "INJECT_CONTEXT") {
    sendResponse(injectContext(msg.contextText));
  }
  return true;
});
