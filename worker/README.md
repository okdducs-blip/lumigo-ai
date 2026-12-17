# LumiGo AI backend (Cloudflare Worker)

This Worker provides a protected server-side endpoint for the LumiGo chat UI.

## Required secrets
Set these as Cloudflare Worker secrets (never commit their values):
- `OPENAI_API_KEY`: an API key from the OpenAI Platform.
- `TURNSTILE_SECRET_KEY`: the secret key for a Cloudflare Turnstile widget.

The public Turnstile site key belongs in the website's `app.js`; it is not a secret.

## Configure and deploy
1. Create a Cloudflare account and a Turnstile widget for hostname `okdducs-blip.github.io`.
2. From a computer with Node.js, install Wrangler and authenticate: `npm install -g wrangler`, then `wrangler login`.
3. In the repository folder, set secrets:
   - `wrangler secret put OPENAI_API_KEY`
   - `wrangler secret put TURNSTILE_SECRET_KEY`
4. Deploy with `wrangler deploy`.
5. Copy the deployed Worker URL into `LUMIGO_API_URL` in `app.js`, and the Turnstile site key into `TURNSTILE_SITE_KEY`.
6. Commit the updated `app.js` and allow GitHub Pages to redeploy.

## API
POST `/api/chat` with JSON:
```json
{ "message": "Hello", "turnstileToken": "..." }
```
Returns `{ "answer": "..." }`.

## Important
- GitHub Pages hosts static files only; it cannot run this backend.
- The Worker checks the allowed website origin and verifies Turnstile before calling the OpenAI Responses API.
- Add Cloudflare rate limiting, spending limits, monitoring, and a privacy notice before opening the chat to the public.
- The Worker has no conversation storage; each request is sent as a single user message.
