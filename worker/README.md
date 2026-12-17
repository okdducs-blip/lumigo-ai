# LumiGo AI backend

## Add these Cloudflare Worker settings
Existing settings stay unchanged. Add the following:
- SUPABASE_URL — Project URL, Worker variable.
- SUPABASE_ANON_KEY — publishable/anon key, Worker variable.
- SUPABASE_SERVICE_ROLE_KEY — service_role/secret key, Worker Secret only. Never put it in GitHub or app.js.

Existing secrets: OPENAI_API_KEY and TURNSTILE_SECRET_KEY.
Existing variables: ALLOWED_ORIGIN, ALLOWED_HOSTNAME, OPENAI_MODEL.

## Supabase setup
1. Create a Supabase project.
2. Run the complete supabase/schema.sql script in SQL Editor.
3. Copy Project URL and publishable/anon key into the two placeholders in app.js.
4. Add Project URL and anon key as Worker variables; add service_role key as a Worker Secret.
5. Keep email confirmation enabled where available.

## Deploy
Cloudflare > Workers & Pages > lumigo-ai-api > Edit code. Replace the entire Worker editor with worker/index.js from this repository, then Deploy. Keep existing settings.

## Behavior
Email/password signup and login use Supabase Auth. The Worker verifies the user's access token. Supabase RPC enforces 10 AI requests per account per UTC day. Conversation history remains in the current browser tab only. Payments and persistent cross-device chat history are not implemented.
