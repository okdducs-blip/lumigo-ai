# LumiGo AI

LumiGo is a multilingual AI assistant web app in beta, built with a responsive white, blue and gold interface.

## What is currently connected
- GitHub Pages hosts the web application.
- Supabase Auth supports email/password sign-up, sign-in, password-reset email requests and password recovery. Recovery email delivery and redirect allowlisting must be configured in Supabase Auth.
- The frontend points to a Cloudflare Worker endpoint; the Worker source validates Supabase sessions, Turnstile tokens and daily quota. The Worker now accepts modern Supabase publishable/secret keys (with legacy-key fallback) and bounds upstream request timeouts. Live Worker runtime configuration and provider availability still require a real end-to-end check.
- Cloudflare Turnstile provides an anti-abuse check.
- The Worker is configured to call the OpenAI Responses API using an allowlist of model IDs; a successful mock test does not prove the configured provider model is enabled for the deployed account.
- Supabase enforces a limit of 10 AI requests per account per UTC day. After sign-in, the UI reads the current account's usage row through its own RLS-protected SELECT policy.
- A reserved daily use is refunded when the AI provider fails or returns an empty response, when the refund RPC succeeds.
- Multi-Agent Hub now sends four independent parallel specialist requests (Research, Strategy, Execution and Reviewer) and combines their separate outputs. It uses the selected model and one reserved daily quota unit; no external actions are executed.

## Not yet implemented
- Apple and Google OAuth are intentionally disabled until each provider is configured in Supabase.
- Passkey sign-in and registration are wired using Supabase Auth's experimental WebAuthn API (Supabase JS 2.105.0), but the UI remains disabled until the Supabase Auth Passkeys setting and GitHub Pages relying-party domain are verified. `.github/workflows/configure-passkeys.yml` requires the repository secret `SUPABASE_ACCESS_TOKEN`; the latest workflow skipped the configuration step because that secret is absent. After enabling, iPhone users can save a passkey in iCloud Keychain.
- Browser speech playback is available when the device supports Speech Synthesis; speech-to-text is enabled only when the browser exposes the Web Speech Recognition API. These browser features are not a cloud voice model, and recognition behavior depends on the browser/OS.
- Image analysis accepts JPG, PNG and WebP files up to 4 MB and is enabled only with GPT-6.1 Terra or GPT-6.3 Astra. Images are sent to the AI provider only after the user presses Send and are not retained in chat history by the frontend. Provider-side handling follows the provider's terms and data controls.
- Persistent chat history across browser sessions/devices.
- Payments, subscriptions, invoices, refunds and transaction reconciliation.
- Actual video generation. The Video AI area is a UI preview only.
- Independent multi-agent orchestration and external tool execution.

Do not market unavailable features as live. Do not accept payments until billing, entitlements, support and refund flows are implemented and tested.

## Deploy
1. Set GitHub Pages source to **GitHub Actions**.
2. Cloudflare Worker deployment is defined in `.github/workflows/worker-deploy.yml`; it requires the GitHub Actions repository secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. If they are missing, the Worker tests run and deployment is skipped.
2. Push changes to `main` or manually run **Deploy LumiGo AI to GitHub Pages**.
3. Check the Actions run's build and deploy jobs.

## Security
- Frontend Supabase publishable/anon key is public by design; protect data with RLS.
- Never put Supabase service-role keys, OpenAI keys or Turnstile secret keys in frontend files or Git.
- Configure secrets only in the relevant provider dashboard.
- Run `supabase/schema.sql` in the Supabase SQL Editor when setting up or updating the database.
- The Worker source is in `worker/index.js`; configuration notes are in [worker/README.md](worker/README.md).

## Tests
The GitHub Actions workflow checks JavaScript syntax and runs Worker, site-smoke and local-tool regression tests with Node's built-in test runner. These automated tests do not verify the live Cloudflare Worker, live OpenAI model availability, email delivery, real-device behavior or end-to-end payments.

## Advanced Intelligence implementation status
- **Safe AI Scanner (local beta):** static pattern checks run in the browser; source text is not uploaded. It is not a full security audit.
- **Quantum-inspired Optimizer (local beta):** priority-first greedy scheduling runs in the browser; it does not use quantum hardware.
- **Multi-Agent Hub:** remains a single-request role-guided planning preview, not independent autonomous agents.
- **Non-Textual AI (browser voice + image vision beta):** browser-based speech input/playback is available when supported; JPG/PNG/WebP image analysis (up to 4 MB) is routed to GPT-6.1 Terra or GPT-6.3 Astra. Video generation and advanced cloud audio remain in development.
- **Sovereign Cloud / Local AI:** roadmap pending infrastructure, deployment and data-governance work.
- **Bio-Tech & Neural API:** research direction only; no live biological/neural data integrations or medical diagnosis.
