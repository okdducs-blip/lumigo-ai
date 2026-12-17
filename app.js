// LumiGo AI frontend configuration.
// These are public configuration values, never secret keys.
const LUMIGO_API_URL = "https://lumigo-ai-api.okdducs.workers.dev";
const TURNSTILE_SITE_KEY = "PASTE_TURNSTILE_SITE_KEY_HERE";

const form = document.getElementById("chat-form");
const input = document.getElementById("chat-input");
const send = document.getElementById("chat-send");
const messages = document.getElementById("chat-messages");
const status = document.getElementById("chat-status");
const turnstileContainer = document.getElementById("turnstile-container");
let turnstileToken = "";
let turnstileWidgetId = null;
let busy = false;

function addMessage(text, who) {
  const row = document.createElement("div");
  row.className = who === "user" ? "message user-message" : "message assistant-message";
  if (who !== "user") {
    const avatar = document.createElement("span");
    avatar.className = "message-avatar";
    avatar.textContent = "∞";
    row.appendChild(avatar);
  }
  const bubble = document.createElement("p");
  bubble.textContent = text;
  row.appendChild(bubble);
  messages.appendChild(row);
  messages.scrollTop = messages.scrollHeight;
}

function configured() {
  return LUMIGO_API_URL.startsWith("https://") &&
    !LUMIGO_API_URL.includes("PASTE_") &&
    TURNSTILE_SITE_KEY.length > 10 &&
    !TURNSTILE_SITE_KEY.includes("PASTE_");
}

function updateReady() {
  const ready = configured() && !!turnstileToken && !busy;
  input.disabled = !configured() || busy;
  send.disabled = !ready;
  if (!configured()) status.textContent = "Máy chủ AI chưa được cấu hình";
  else if (!turnstileToken) status.textContent = "Đang chờ xác minh bảo mật";
  else status.textContent = busy ? "LumiGo đang trả lời..." : "Đã kết nối bảo mật";
}

if (configured()) {
  const script = document.createElement("script");
  script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
  script.async = true;
  script.defer = true;
  script.onload = () => {
    turnstileWidgetId = window.turnstile.render(turnstileContainer, {
      sitekey: TURNSTILE_SITE_KEY,
      callback: token => { turnstileToken = token; updateReady(); },
      "expired-callback": () => { turnstileToken = ""; updateReady(); },
      "error-callback": () => { turnstileToken = ""; updateReady(); }
    });
    updateReady();
  };
  document.head.appendChild(script);
} else {
  turnstileContainer.textContent = "Bảo mật Turnstile sẽ hiển thị sau khi cấu hình máy chủ.";
  updateReady();
}

form.addEventListener("submit", async event => {
  event.preventDefault();
  const message = input.value.trim();
  if (!message || busy || !configured() || !turnstileToken) return;
  addMessage(message, "user");
  input.value = "";
  busy = true;
  updateReady();
  try {
    const response = await fetch(LUMIGO_API_URL.replace(/\/$/, "") + "/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message, turnstileToken })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Không thể kết nối LumiGo lúc này.");
    addMessage(data.answer || "LumiGo chưa có câu trả lời.", "assistant");
  } catch (error) {
    addMessage(error.message || "Có lỗi kết nối. Vui lòng thử lại.", "assistant");
  } finally {
    busy = false;
    turnstileToken = "";
    if (window.turnstile && turnstileWidgetId !== null) window.turnstile.reset(turnstileWidgetId);
    updateReady();
  }
});
