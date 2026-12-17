# LumiGo AI backend (Cloudflare Worker)

This Worker provides the protected server-side endpoint for the LumiGo chat UI.

## Required Worker secrets

Set these in Cloudflare Worker Settings > Variables and Secrets as **Secret** values:
- `OPENAI_API_KEY`: API key from the OpenAI Platform.
- `TURNSTILE_SECRET_KEY`: secret key for the Cloudflare Turnstile widget.

Never put either secret in GitHub files or website JavaScript. The public Turnstile site key belongs in `app.js`.

## Deploy from the Cloudflare dashboard (iPhone-friendly)

1. Open Cloudflare > Workers & Pages > `lumigo-ai-api`.
2. Open **Edit code**.
3. Replace the editor contents with the complete contents of `worker/index.js` from this repository.
4. Choose **Deploy** and wait for the deployment confirmation.
5. Keep the existing Worker name, URL, secrets, and variables unchanged.

If the dashboard offers a code editor preview, make sure the complete file is pasted before deploying. Do not share secret values in chat or screenshots.

## Current API

Send a POST request to `/api/chat` with JSON containing:
- `message`: the newest user message (1–4000 characters).
- `history`: up to 10 earlier user/assistant messages from the current browser session.
- `turnstileToken`: a fresh Turnstile verification token.

The Worker validates the history and sends it with the newest message to the AI. The browser keeps the recent conversation only in memory; refreshing or closing the tab starts a new conversation. No account-based or cross-device history exists yet.

The response is `{ "answer": "..." }`.

## Important before public launch

- GitHub Pages hosts static files only; it cannot run this backend.
- The Worker checks the allowed website origin and verifies Turnstile before calling the OpenAI Responses API.
- Configure rate limiting and spending limits, monitor usage, and publish privacy/terms information before opening the chat widely.
- User accounts, usage quotas, paid subscriptions, and payment processing are not implemented yet.
