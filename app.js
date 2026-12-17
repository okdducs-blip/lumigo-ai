// LumiGo AI frontend configuration.
// Public values only. Never place secret keys in this file.
const LUMIGO_API_URL = "https://lumigo-ai-api.okdducs.workers.dev";
const TURNSTILE_SITE_KEY = "0x4AAAAAAGzq3puagJKTQQHT";

const form = document.getElementById("chat-form");
const input = document.getElementById("chat-input");
const send = document.getElementById("chat-send");
const messages = document.getElementById("chat-messages");
const status = document.getElementById("chat-status");
const turnstileContainer = document.getElementById("turnstile-container");

let turnstileToken = "";
let turnstileWidgetId = null;
let busy = false;
// Conversation context is kept in this browser tab for the current session.
const conversation = [];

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
    if (!window.turnstile) {
      status.textContent = "Không tải được xác minh bảo mật. Hãy tải lại trang.";
      return;
    }
    turnstileWidgetId = window.turnstile.render(turnstileContainer, {
      sitekey: TURNSTILE_SITE_KEY,
      callback: token => { turnstileToken = token; updateReady(); },
      "expired-callback": () => { turnstileToken = ""; updateReady(); },
      "error-callback": () => { turnstileToken = ""; updateReady(); }
    });
    updateReady();
  };
  script.onerror = () => {
    status.textContent = "Không tải được xác minh bảo mật. Hãy tải lại trang.";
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
      body: JSON.stringify({
        message,
        history: conversation.slice(-10),
        turnstileToken
      })
    });
    let data;
    try {
      data = await response.json();
    } catch {
      throw new Error("Máy chủ trả về dữ liệu không hợp lệ. Hãy thử lại.");
    }
    if (!response.ok) throw new Error(data.error || "Không thể kết nối LumiGo lúc này.");

    const answer = data.answer || "LumiGo chưa có câu trả lời.";
    addMessage(answer, "assistant");
    conversation.push(
      { role: "user", content: message },
      { role: "assistant", content: answer }
    );
    // Keep only the most recent five exchanges in this browser session.
    if (conversation.length > 10) conversation.splice(0, conversation.length - 10);
  } catch (error) {
    addMessage(error.message || "Có lỗi kết nối. Vui lòng thử lại.", "assistant");
  } finally {
    busy = false;
    turnstileToken = "";
    if (window.turnstile && turnstileWidgetId !== null) {
      window.turnstile.reset(turnstileWidgetId);
    }
    updateReady();
  }
});
