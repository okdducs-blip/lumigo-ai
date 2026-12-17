# LumiGo AI backend

## Cloudflare Worker configuration

Required Worker variables:
- `SUPABASE_URL`
- `SUPABASE_PUBLISHABLE_KEY` (recommended; `SUPABASE_ANON_KEY` remains supported for migration)
- `ALLOWED_ORIGIN` (exact GitHub Pages origin)
- `ALLOWED_HOSTNAME` (Turnstile hostname, without scheme)

Required Worker secrets:
- `SUPABASE_SECRET_KEY` (recommended; `SUPABASE_SERVICE_ROLE_KEY` remains supported temporarily for migration)
- `OPENAI_API_KEY`
- `TURNSTILE_SECRET_KEY`

Never put service-role, OpenAI or Turnstile secret keys in GitHub files or browser code.

## Supabase setup
1. Run the complete `supabase/schema.sql` script in the Supabase SQL Editor.
2. Use the project URL and publishable/anon key in `app.js` and as Worker variables.
3. Store the Supabase secret key only as a Worker secret. Prefer the modern `sb_secret_...` key; never put it in browser code or Git. The Worker sends this opaque key in the `apikey` header only (it is not a JWT), while legacy JWT-based `service_role` keys are sent in both `apikey` and `Authorization: Bearer`.
4. Keep email confirmation enabled if that matches the intended account policy.

## Automated deploy from GitHub
The repository includes `.github/workflows/worker-deploy.yml`. It runs Worker syntax and regression tests on Worker changes. It deploys automatically only after both GitHub Actions repository secrets exist:
- `CLOUDFLARE_API_TOKEN` (Workers Scripts: Edit permission for the target account)
- `CLOUDFLARE_ACCOUNT_ID`

The workflow uses Wrangler `--keep-vars` so dashboard-configured non-secret Worker variables are retained. Existing Worker secrets must remain configured in Cloudflare. If the two GitHub secrets are missing, tests still run and the deploy job is skipped with a warning; no runtime deployment is claimed.

## Deploy
Open Cloudflare > Workers & Pages > `lumigo-ai-api`. Deploy the contents of `worker/index.js`, preserving the configured variables and secrets.

## Current behavior and limitations
- `GET /health` returns a minimal `{ status: "ok" }` response for post-deploy availability checks; it does not expose configuration or secrets.
- `POST /api/chat` accepts optional PNG/JPEG/WebP image data URLs up to 4 MB. Image input is forwarded to the Responses API only for the allowlisted vision-capable models `gpt-6.1-terra` and `gpt-6.3-astra`; malformed or oversized images are rejected before provider calls. Each image request still consumes one daily quota slot.
- Email/password signup and login use Supabase Auth.
- The Worker validates the Supabase access token, checks Turnstile, reserves a daily quota slot and calls the OpenAI Responses API. Supabase Auth, Turnstile, quota RPC and provider requests all have bounded timeouts.
- If the provider errors or returns no text, the Worker attempts to refund the reserved quota slot.
- The daily quota is 10 calls per account per UTC day.
- Chat history exists only in the current browser session and is not persisted across devices.
- Payments, subscriptions and actual video generation are not implemented.
