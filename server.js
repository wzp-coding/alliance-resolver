'use strict';
/**
 * server.js — alliance-resolver backend for the electronic wardrobe.
 * Node stdlib only (http, no npm install needed).
 *
 *   PORT=3001 node server.js
 *
 * Endpoints:
 *   GET  /health   -> { ok, configured: { taobao, pdd, aggregator }, demo_mode }
 *   POST /resolve  -> { url } or { text }
 *     Parses the platform + product id from the share text, then calls
 *     the configured OFFICIAL alliance API on the server side and
 *     returns normalized { platform, product_id, title, price,
 *     image_url, category, source, demo }.
 *
 * Demo mode: when no alliance credentials are configured, Taobao
 * requests with an explicit numeric product id return demo:true with
 * price:null and image_url:null. NOTHING is fabricated: the only title
 * ever returned in demo mode is the title fragment the USER pasted in
 * the share text, labelled title_from_share_text, or null.
 *
 * Verified test product (user-pasted, 2026-12-01):
 *   short link https://e.tb.cn/h.jKbPGLm?tk=bVXD6iQzXsT
 *   tk bVXD6iQzXsT, share fragment "CZ005 SENMA/森马官方旗舰老爹鞋男",
 *   product id 1100817610956 (learned only from a live browser
 *   redirect; NOT in the share text). Title, price and main image
 *   were NOT verified — the product page was blocked by a login wall.
 *   Demo output for this id therefore has price:null, image_url:null.
 *   The skeleton button text "折后￥605.4起" seen on that blocked page
 *   is NOT a confirmed price and is never returned here.
 *
 * Douyin: there is NO official public 巨量百应 / 精选联盟
 * product-detail-by-ID API found on 2026-12-01. Douyin's official
 * route is the merchant-side 抖店开放平台 product/detail, which only
 * returns a shop's OWN products. This server therefore returns
 * DOUYIN_NO_OFFICIAL_API for Douyin links unless the user has
 * explicitly enabled the Method B aggregator fallback.
 *
 * No scraping: this server never fetches a Taobao/Pinduoduo/Douyin
 * product page, never logs in, never uses cookies, never bypasses a
 * login wall or captcha. It only calls official alliance APIs (and,
 * if explicitly enabled, the configured aggregator).
 *
 * Alibaba Cloud FC 3.0 (Web function, recommended):
 *   Create a Web function, runtime Node.js 20, startup command
 *   `node server.js`, listening port 9000. FC sets PORT to the
 *   listening port; this file listens on 0.0.0.0:$PORT with
 *   keep-alive enabled, as FC requires. No code change is needed
 *   beyond this file — see fc/README.md for the console steps.
 *   CORS is handled here (Access-Control-Allow-Origin: *), because
 *   the wardrobe page is a static page on another origin and calls
 *   POST /resolve from the browser.
 *   An event-function alternative (HTTP trigger, index.handler)
 *   is in fc/index.js and reuses handleResolve below.
 */
const http = require('http');
const { parseShare } = require('./lib/parse');
const taobao = require('./lib/taobao');
const pdd = require('./lib/pdd');
const aggregator = require('./lib/aggregator');

const PORT = Number(process.env.FC_SERVER_PORT || process.env.PORT || 3001);
const env = process.env;

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

function send(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body), ...CORS_HEADERS });
  res.end(body);
}

// FC (and browsers) may call /health?x=1 or /resolve/ — match the path only.
function pathnameOf(rawUrl) {
  try {
    const p = new URL(rawUrl || '/', 'http://localhost').pathname;
    return p.length > 1 ? p.replace(/\/+$/, '') : p;
  } catch {
    return (rawUrl || '/').split('?')[0].replace(/\/+$/, '') || '/';
  }
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 20000) req.destroy(); });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

async function handleResolve(payload) {
  const input = payload.url || payload.text || '';
  const parsed = parseShare(input);

  if (parsed.error === 'EMPTY_INPUT' || parsed.error === 'NO_URL_FOUND') {
    return { status: 400, body: { ok: false, code: parsed.error, message: 'Paste a whole share text or product link (Taobao / Pinduoduo / Douyin).' } };
  }
  if (parsed.platform === 'unknown') {
    return { status: 400, body: { ok: false, code: 'UNKNOWN_PLATFORM', message: 'Could not recognise the platform from this link. Supported: Taobao/Tmall, Pinduoduo, Douyin.' } };
  }

  // --- Taobao ---------------------------------------------------------
  if (parsed.platform === 'taobao') {
    if (parsed.error === 'SHORT_LINK_NO_ID') {
      return { status: 422, body: { ok: false, code: 'SHORT_LINK_NO_ID', platform: 'taobao', tk: parsed.tk, title_from_share_text: parsed.title_from_share_text, message: 'This is a Taobao short link (e.tb.cn) and it contains no numeric product id. Open the full product page and copy the link with id=..., or paste the full link. This server does not follow the short link or fetch the product page.' } };
    }
    if (taobao.configured(env)) {
      const r = await taobao.getItemInfo([parsed.product_id], env);
      if (!r.ok) return { status: 502, body: { ok: false, code: r.code, message: r.message } };
      return { status: 200, body: { ok: true, ...r.items[0] } };
    }
    // Demo mode: no credentials, no real call, nothing fabricated.
    return { status: 200, body: { ok: true, demo: true, source: 'demo', platform: 'taobao', product_id: parsed.product_id, title: parsed.title_from_share_text, title_from_share_text: parsed.title_from_share_text, price: null, image_url: null, category: null, message: 'Demo mode: TAOBAO_APP_KEY / TAOBAO_APP_SECRET are not configured, so no real alliance call was made. Price and image are null (unverified). Configure the keys to get real title / price / main image.' } };
  }

  // --- Pinduoduo ------------------------------------------------------
  if (parsed.platform === 'pinduoduo') {
    // goodsSign is required and was not in the link; do not guess it.
    const r = await pdd.getGoodsDetail(parsed.goods_sign || null, env);
    if (!r.ok) {
      // If the aggregator fallback is explicitly enabled, offer it as
      // the only path for PDD links without a goodsSign.
      if (r.code === 'PDD_GOODS_SIGN_REQUIRED' && aggregator.configured(env)) {
        const a = await aggregator.resolveViaAggregator(parsed, env);
        if (a.ok) return { status: 200, body: { ok: true, ...a.item } };
        return { status: 502, body: { ok: false, code: a.code, message: a.message } };
      }
      return { status: 422, body: { ok: false, code: r.code, platform: 'pinduoduo', goods_id: parsed.goods_id || null, message: r.message } };
    }
    return { status: 200, body: { ok: true, ...r.items[0] } };
  }

  // --- Douyin ---------------------------------------------------------
  if (parsed.platform === 'douyin') {
    if (aggregator.configured(env)) {
      const a = await aggregator.resolveViaAggregator(parsed, env);
      if (a.ok) return { status: 200, body: { ok: true, ...a.item } };
      return { status: 502, body: { ok: false, code: a.code, message: a.message } };
    }
    return { status: 422, body: { ok: false, code: 'DOUYIN_NO_OFFICIAL_API', platform: 'douyin', product_id: parsed.product_id, message: 'No official public 巨量百应 / 精选联盟 product-detail-by-ID API was found (checked 2026-12-01). Douyin\'s official route is the merchant-side 抖店开放平台 product/detail, which only returns a shop\'s own products. Enable the Method B aggregator fallback (AGGREGATOR_ENABLED=true) to resolve Douyin links, or upload a product screenshot instead.' } };
  }

  return { status: 400, body: { ok: false, code: 'UNSUPPORTED', message: 'Unsupported platform.' } };
}

const server = http.createServer(async (req, res) => {
  try {
    // CORS preflight from the wardrobe static page (another origin).
    if (req.method === 'OPTIONS') {
      res.writeHead(204, { ...CORS_HEADERS, 'Content-Length': '0' });
      return res.end();
    }
    const path = pathnameOf(req.url);
    if (req.method === 'GET' && (path === '/health' || path === '/')) {
      return send(res, 200, {
        ok: true,
        configured: { taobao: taobao.configured(env), pdd: pdd.configured(env), aggregator: aggregator.configured(env) },
        demo_mode: !taobao.configured(env) && !pdd.configured(env),
      });
    }
    if (req.method === 'POST' && path === '/resolve') {
      const raw = await readBody(req);
      let payload = {};
      try { payload = JSON.parse(raw || '{}'); } catch { return send(res, 400, { ok: false, code: 'BAD_JSON', message: 'Body must be JSON: { "url": "..." } or { "text": "..." }' }); }
      const out = await handleResolve(payload);
      return send(res, out.status, out.body);
    }
    return send(res, 404, { ok: false, code: 'NOT_FOUND', message: 'Use GET /health or POST /resolve.' });
  } catch (e) {
    return send(res, 500, { ok: false, code: 'INTERNAL_ERROR', message: String(e && e.message || e) });
  }
});

// FC requires: listen on 0.0.0.0 (never 127.0.0.1), keep-alive on,
// and start within 120s. Locally this is identical to before.
server.timeout = 0;
server.keepAliveTimeout = 0;

if (require.main === module) {
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`alliance-resolver listening on http://0.0.0.0:${PORT}`);
    console.log(`taobao configured: ${taobao.configured(env)}, pdd configured: ${pdd.configured(env)}, aggregator enabled: ${aggregator.configured(env)}`);
  });
}

module.exports = { server, handleResolve };
