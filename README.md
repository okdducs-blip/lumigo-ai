# LumiGo AI

A responsive landing page for LumiGo AI, using a clean white, blue and gold visual identity.

## Current status
- Responsive Vietnamese landing page.
- CSS robot mascot illustration.
- Feature and introduction sections.
- GitHub Pages deployment workflow.

## Publish with GitHub Pages
1. Open **Settings → Pages** in this repository.
2. Set the build and deployment source to **GitHub Actions**.
3. Push to `main` or manually run the **Deploy LumiGo AI to GitHub Pages** workflow.

## Important
The current site is a landing page only. The AI chat, user accounts, subscriptions, payments and email collection are not connected yet. Do not enter API secrets in frontend files. A secure backend and configured provider accounts are required before accepting users or payments.

## AI chat backend
A Cloudflare Worker backend scaffold is in `worker/index.js`. Setup instructions are in [worker/README.md](worker/README.md). The public chat UI stays disabled until a Worker URL and Turnstile site key are configured in `app.js`. Never commit API keys or Turnstile secret keys.
