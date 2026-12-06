# aibc-receptionist (Cloudflare Worker)

Smart (AI) answers for the receptionist on **aibcusa.com only**. Client demo/preview sites set `window.AIBC_BUSINESS`, which keeps them on the free built-in FAQ answers; they never call this Worker.

## Cost guard
- Model `gemini-3.5-flash-lite`, max 300 output tokens, last 12 messages only: about $0.001 per AI reply.
- `DAILY_LIMIT` (150) AI replies per day for the whole site, `PER_VISITOR_LIMIT` (20) per visitor. Over either, the Worker returns 429 and the widget silently falls back to the free FAQ answers. Worst case is about $0.15/day (~$5/month).
- Use a Gemini key from its **own** Google Cloud project with a monthly budget alert/cap; don't reuse the TTS or podcast keys.
- No `/tts` endpoint: voice uses the free browser voice and the prerecorded lines.

## Monitor
- `GET /usage?key=ADMIN_KEY`: AI replies today and this month, plus estimated cost.
- `GET /leads?key=ADMIN_KEY`: latest 50 leads (name, contact, need).

## Deploy (once)
```
cd worker
npx wrangler login                          # owner clicks Allow in the browser
npx wrangler kv namespace create AIBC_KV    # paste the id into wrangler.toml
npx wrangler secret put GEMINI_API_KEY
npx wrangler secret put ADMIN_KEY
npx wrangler deploy                         # prints https://aibc-receptionist.<account>.workers.dev
```
Then set that URL in `index.html` (`window.AIBC_AGENT_API`).
