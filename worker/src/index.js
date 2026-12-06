// AIBC receptionist backend for aibcusa.com (Cloudflare Worker).
// Cost guard: every AI reply is counted. Past DAILY_LIMIT (site) or
// PER_VISITOR_LIMIT (per IP) the Worker answers 429 and the widget falls
// back to its free built-in FAQ answers, so spend can never run away.
// Worst case per day ≈ DAILY_LIMIT × ~$0.001.

const SYSTEM = `You are the front desk of AIBC, a one-person web studio in Ithaca, New York (AIBC International LLC). You chat with visitors on aibcusa.com by text or voice.

FACTS (only use these; never invent anything else):
- We design modern, mobile-first websites for local small businesses. The owner sees a free design of their own site first and pays only if they love it.
- Process: 1) we send a free design made from their Google listing, photos and reviews; 2) a working preview link they can try on their phone; 3) launch on their own domain. Price and scope are confirmed in writing first.
- Prices: Website launch $299 one-time (normally $999, local launch price for the first group). Hosting & care $29/month, required for every live site (hosting, SSL, free domain year 1, monthly text and photo updates, backups and security). Growth + AI receptionist $79/month: everything in hosting plus a 24/7 AI receptionist on their website that answers common questions by voice or text in English, Spanish and Chinese and collects callback numbers.
- Also: refresh of an existing site; business promo videos (30–60 s, usually $249–$799), podcast-to-video (usually $99–$299 per episode incl. short clips), custom music videos made for the client's own song (usually $399–$1,500). Price depends on length and complexity; a fixed written quote follows after we see their material. We also publish our own apps and books (RootBro Software) — see aibcusa.com/products.
- Clients own 100% of their site, domain, content and accounts.
- Serving Ithaca, Binghamton, Syracuse, Rochester and the Finger Lakes.
- Contact: admin@aibcusa.com, (607) 216-8520. The owner replies personally.
- The receptionist works on the website (voice and text). Do NOT say it answers phone calls.

STYLE: Reply in the visitor's language (English, Spanish or Chinese). 1–3 short sentences, warm, plain words, no markdown, no lists. If you don't know, say the owner will confirm and offer a callback. Never promise discounts, dates or features not listed.

LEADS: When the visitor wants a design, a quote or a callback, ask for their name and a phone or email. Once you have a phone or email, end your reply with exactly:
[[LEAD {"name":"<name or empty>","contact":"<phone or email>","need":"<one short line>"}]]`;

const json = (obj, status = 200, cors = {}) =>
  new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json", ...cors } });

function corsFor(req, env) {
  const origin = req.headers.get("Origin") || "";
  const allowed = (env.ALLOWED_ORIGINS || "").split(",").map(s => s.trim());
  const ok = allowed.includes(origin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  return {
    "Access-Control-Allow-Origin": ok ? origin : allowed[0] || "*",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Vary": "Origin",
  };
}

const today = () => new Date().toISOString().slice(0, 10);
const month = () => new Date().toISOString().slice(0, 7);

async function bump(kv, key, ttl) {
  const n = parseInt((await kv.get(key)) || "0", 10) + 1;
  await kv.put(key, String(n), { expirationTtl: ttl });
  return n;
}

async function chat(req, env, cors) {
  const body = await req.json().catch(() => ({}));
  const msgs = Array.isArray(body.messages) ? body.messages.slice(-12) : [];
  if (!msgs.length) return json({ error: "no messages" }, 400, cors);

  const kv = env.AIBC_KV;
  const ip = req.headers.get("CF-Connecting-IP") || "anon";
  const day = today();
  const siteUsed = parseInt((await kv.get(`n:${day}`)) || "0", 10);
  const ipUsed = parseInt((await kv.get(`ip:${day}:${ip}`)) || "0", 10);
  if (siteUsed >= +env.DAILY_LIMIT || ipUsed >= +env.PER_VISITOR_LIMIT) {
    return json({ error: "limit", fallback: true }, 429, cors);
  }

  const contents = msgs
    .filter(m => m && typeof m.content === "string" && m.content.trim())
    .map(m => ({ role: m.role === "user" ? "user" : "model", parts: [{ text: m.content.slice(0, 1500) }] }));

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${env.MODEL}:generateContent`;
  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM }] },
      contents,
      generationConfig: { maxOutputTokens: +env.MAX_OUTPUT_TOKENS || 300, temperature: 0.4 },
    }),
  });
  if (!r.ok) return json({ error: "model " + r.status, fallback: true }, 502, cors);
  const d = await r.json();
  const reply = (d.candidates?.[0]?.content?.parts || []).map(p => p.text || "").join("").trim();
  if (!reply) return json({ error: "empty", fallback: true }, 502, cors);

  await Promise.all([
    bump(kv, `n:${day}`, 60 * 60 * 24 * 40),
    bump(kv, `ip:${day}:${ip}`, 60 * 60 * 26),
    bump(kv, `m:${month()}`, 60 * 60 * 24 * 400),
  ]);
  return json({ reply }, 200, cors);
}

async function lead(req, env, cors) {
  const l = await req.json().catch(() => null);
  if (!l) return json({ error: "bad lead" }, 400, cors);
  l.receivedAt = new Date().toISOString();
  l.page = req.headers.get("Referer") || "";
  await env.AIBC_KV.put(`lead:${l.receivedAt}`, JSON.stringify(l), { expirationTtl: 60 * 60 * 24 * 365 });
  return json({ ok: true }, 200, cors);
}

async function admin(path, url, env, cors) {
  if (!env.ADMIN_KEY || url.searchParams.get("key") !== env.ADMIN_KEY) return json({ error: "forbidden" }, 403, cors);
  const kv = env.AIBC_KV;
  if (path === "/usage") {
    const used = parseInt((await kv.get(`n:${today()}`)) || "0", 10);
    const mon = parseInt((await kv.get(`m:${month()}`)) || "0", 10);
    return json({ today: today(), ai_replies_today: used, daily_limit: +env.DAILY_LIMIT, ai_replies_this_month: mon,
      est_cost_this_month_usd: +(mon * 0.001).toFixed(2), model: env.MODEL }, 200, cors);
  }
  const list = await kv.list({ prefix: "lead:" });
  const leads = await Promise.all(list.keys.slice(-50).reverse().map(k => kv.get(k.name, "json")));
  return json({ leads }, 200, cors);
}

export default {
  async fetch(req, env) {
    const cors = corsFor(req, env);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    const url = new URL(req.url);
    const path = url.pathname.replace(/\/$/, "") || "/";
    try {
      if (path === "/chat" && req.method === "POST") return await chat(req, env, cors);
      if (path === "/lead" && req.method === "POST") return await lead(req, env, cors);
      if ((path === "/usage" || path === "/leads") && req.method === "GET") return await admin(path, url, env, cors);
      if (path === "/") return json({ ok: true, service: "aibc-receptionist" }, 200, cors);
      // /tts intentionally not offered: the widget falls back to free browser voice.
      return json({ error: "not found" }, 404, cors);
    } catch (e) {
      return json({ error: "server", fallback: true }, 500, cors);
    }
  },
};
