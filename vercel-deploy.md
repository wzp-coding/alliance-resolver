# Vercel (no-card) route for alliance-resolver — prepared 2026-12-04

## Why this exists
Render blocked service creation on 2026-12-03 22:50 CST: it requires a
credit card for identity verification (temporary $1 authorisation,
"won't be charged") before creating even a free service. No card has
been added and the user has not answered the bind-or-not question in
the wardrobe side chat. Vercel Hobby is $0, personal non-commercial,
and needs no credit card (checked 2026-12-04 via Vercel pricing
guides; Hobby cannot be charged, usage pauses at the cap instead).

## What was prepared (local only, NOT deployed, NOT pushed)
- `api/health.js` — GET /health, same response shape as server.js.
- `api/resolve.js` — POST /resolve, reuses `handleResolve` from
  server.js, so Taobao/Pinduoduo/Douyin logic, demo mode and error
  codes are identical.
- `vercel.json` — rewrites /health -> /api/health and /resolve ->
  /api/resolve, so the wardrobe 商品解析 panel keeps the same URL
  shape; only the domain changes. Function timeouts: health 10s,
  resolve 30s.

## Local verification (2026-12-04, node)
- `api/health` mock call: 200, demo_mode true, all configured false.
- `api/resolve` full Taobao link id=1100817610956: 200, demo:true,
  price null, image null (no fabricated data).
- `api/resolve` Senma short link e.tb.cn/h.jKbPGLm: 422
  SHORT_LINK_NO_ID, title fragment preserved.
- OPTIONS preflight: 204.
- Existing suite `node test/parse.test.js`: 12/12 passed, unchanged.

## Steps left (needs the user's choice, then browser/GitHub work)
1. User chooses Vercel instead of binding a card on Render.
2. Add these three new files to the GitHub repo
   https://github.com/wzp-coding/alliance-resolver (local folder is
   NOT a git clone, so upload via GitHub web / clone + push).
3. In Vercel (sign in with GitHub wzp-coding): Add New Project ->
   Import alliance-resolver -> Hobby, no build command needed
   (no dependencies, `node server.js` is not used on Vercel;
   the api/ functions are the entry points). No card asked.
4. Set env vars in Vercel only when alliance keys exist (same names
   as render.yaml / .env.example); without keys it runs in demo mode.
5. Deploy, note the https://<project>.vercel.app domain, then
   GET /health should return 200 demo_mode true, and POST /resolve
   for the Senma id should return demo:true with price/image null.
6. Fill that domain into the wardrobe 商品解析 panel and click
   检测服务状态.

## Caveats (unverified)
- Vercel may ask for phone/email verification on signup; not checked.
- Access speed from China was not measured; Render was already
  noted as slow from China, Vercel is likely similar, not verified.
- Hobby is personal, non-commercial use only — fits this personal
  wardrobe, but not a commercial launch.
- Render remains the fallback: binding a card there is a $1 temporary
  authorisation, not a charge, per the popup the user saw.
