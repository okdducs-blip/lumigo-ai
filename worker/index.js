export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const allowedOrigin = env.ALLOWED_ORIGIN || "";
    const cors = {
      "Access-Control-Allow-Origin": origin === allowedOrigin ? origin : "null",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Vary": "Origin"
    };

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors });
    }
    if (new URL(request.url).pathname !== "/api/chat") {
      return json({ error: "Not found." }, 404, cors);
    }
    if (request.method !== "POST") {
      return json({ error: "Method not allowed." }, 405, cors);
    }
    if (!allowedOrigin || origin !== allowedOrigin) {
      return json({ error: "Origin not allowed." }, 403, cors);
    }
    if (!env.OPENAI_API_KEY || !env.TURNSTILE_SECRET_KEY) {
      return json({ error: "AI service is not configured yet." }, 503, cors);
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "Invalid JSON body." }, 400, cors);
    }

    const message = typeof body.message === "string" ? body.message.trim() : "";
    const token = typeof body.turnstileToken === "string" ? body.turnstileToken : "";
    if (!message || message.length > 4000) {
      return json({ error: "Message must contain 1–4000 characters." }, 400, cors);
    }
    if (!token) {
      return json({ error: "Please complete the security check." }, 400, cors);
    }

    const history = Array.isArray(body.history) ? body.history : [];
    if (history.length > 10) {
      return json({ error: "Conversation is too long. Please start a new chat." }, 400, cors);
    }
    const safeHistory = [];
    let historyLength = 0;
    for (const item of history) {
      if (!item || !["user", "assistant"].includes(item.role) ||
          typeof item.content !== "string" || !item.content.trim() ||
          item.content.length > 4000) {
        return json({ error: "Invalid conversation history." }, 400, cors);
      }
      historyLength += item.content.length;
      safeHistory.push({ role: item.role, content: item.content });
    }
    if (historyLength > 12000) {
      return json({ error: "Conversation is too long. Please start a new chat." }, 400, cors);
    }

    try {
      const verification = new URLSearchParams({
        secret: env.TURNSTILE_SECRET_KEY,
        response: token
      });
      const verifyResponse = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: verification
      });
      const verifyResult = await verifyResponse.json();
      if (!verifyResult.success) {
        return json({ error: "Security check failed. Please try again." }, 403, cors);
      }
      if (env.ALLOWED_HOSTNAME && verifyResult.hostname !== env.ALLOWED_HOSTNAME) {
        return json({ error: "Security check hostname mismatch." }, 403, cors);
      }

      const aiResponse = await fetch("https://api.openai.com/v1/responses", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${env.OPENAI_API_KEY}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model: env.OPENAI_MODEL || "gpt-6-luna",
          instructions: "You are LumiGo AI, a helpful, clear and friendly assistant. Reply in the language used by the user. Be honest about uncertainty. Do not claim to perform actions you cannot perform.",
          input: [...safeHistory, { role: "user", content: message }],
          max_output_tokens: 700
        })
      });
      const data = await aiResponse.json();
      if (!aiResponse.ok) {
        return json({ error: "The AI provider could not complete the request." }, 502, cors);
      }
      const answer = typeof data.output_text === "string" ? data.output_text : extractText(data.output);
      if (!answer) return json({ error: "The AI returned an empty response." }, 502, cors);
      return json({ answer }, 200, cors);
    } catch {
      return json({ error: "The AI service is temporarily unavailable. Please try again." }, 502, cors);
    }
  }
};

function extractText(output) {
  if (!Array.isArray(output)) return "";
  return output.flatMap(item => Array.isArray(item.content) ? item.content : [])
    .filter(part => part.type === "output_text" && typeof part.text === "string")
    .map(part => part.text).join("\n").trim();
}

function json(data, status, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...headers }
  });
}
