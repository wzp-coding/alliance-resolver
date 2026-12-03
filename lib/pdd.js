'use strict';
/**
 * lib/pdd.js — Duoduo Jinbao (多多进宝) product-detail client.
 *
 * Official interface: pdd.ddk.goods.detail
 *   Request: goods_sign (NOT goods_id — goodsId is deprecated),
 *   pid (promotion slot), custom_parameters, search_id.
 *   Env: PDD_CLIENT_ID, PDD_CLIENT_SECRET, PDD_PID.
 *
 * GAP — READ THIS BEFORE USING:
 *   Converting a share link's numeric goods_id to the goodsSign the
 *   API requires, via an OFFICIAL route, was NOT verified on
 *   2026-12-01. The official SDK/docs say "goodsId is deprecated,
 *   use goodsSign instead" but do not publish a link→goodsSign
 *   conversion in the public docs we could verify. Third-party
 *   services claim to do this conversion, but they are NOT official
 *   and were not verified here. This client therefore REFUSES to
 *   guess a goodsSign: if the request has only a numeric goods_id,
 *   resolve() returns code PDD_GOODS_SIGN_REQUIRED with an
 *   explanation instead of calling the API with a fabricated value.
 *   If the user supplies a goodsSign (e.g. obtained from a
 *   pdd.ddk.goods.search / recommend response, which does return
 *   goodsSign), the call below will work.
 *
 * PDD signing (standard POP signing): sort params, MD5 of
 * secret + key+value... + secret, uppercase hex — same shape as TOP.
 */
const crypto = require('crypto');
const https = require('https');

const ENDPOINT = 'https://gw-api.pinduoduo.com/api/router';

function signPdd(params, secret) {
  const keys = Object.keys(params).sort();
  let base = secret;
  for (const k of keys) base += k + params[k];
  base += secret;
  return crypto.createHash('md5').update(base, 'utf8').digest('hex').toUpperCase();
}

function postForm(url, body) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = https.request({
      hostname: u.hostname, path: u.pathname + u.search, method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body) },
    }, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => resolve({ status: res.statusCode, body: data }));
    });
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

function configured(env) {
  return Boolean(env.PDD_CLIENT_ID && env.PDD_CLIENT_SECRET);
}

async function getGoodsDetail(goodsSign, env, extra = {}) {
  if (!goodsSign) {
    return { ok: false, code: 'PDD_GOODS_SIGN_REQUIRED', message: 'pdd.ddk.goods.detail needs goodsSign, not a numeric goods_id. goodsId is deprecated. No official link→goodsSign conversion was verified, so this resolver will not guess one. Supply goodsSign (returned by pdd.ddk.goods.search / recommend) or resolve the conversion on the official Duoduo Jinbao docs first.' };
  }
  if (!configured(env)) {
    return { ok: false, code: 'PDD_NOT_CONFIGURED', message: 'PDD_CLIENT_ID / PDD_CLIENT_SECRET are not set in the environment. No real API call was made.' };
  }
  const params = {
    type: 'pdd.ddk.goods.detail',
    client_id: env.PDD_CLIENT_ID,
    data_type: 'JSON',
    version: 'V1',
    timestamp: String(Math.floor(Date.now() / 1000)),
    goods_sign: goodsSign,
    pid: env.PDD_PID || '',
    custom_parameters: JSON.stringify({ uid: extra.uid || 'wardrobe' }),
  };
  params.sign = signPdd(params, env.PDD_CLIENT_SECRET);
  const body = new URLSearchParams(params).toString();
  const { status, body: raw } = await postForm(ENDPOINT, body);
  let json;
  try { json = JSON.parse(raw); } catch { return { ok: false, code: 'BAD_RESPONSE', message: `Pinduoduo API returned non-JSON (HTTP ${status}).`, raw: raw.slice(0, 500) }; }
  if (json.error_response) {
    return { ok: false, code: 'PDD_API_ERROR', message: json.error_response.error_msg || 'Pinduoduo API error', raw: json.error_response };
  }
  const details = (json.goods_detail_response && json.goods_detail_response.goods_details) || [];
  if (details.length === 0) {
    return { ok: false, code: 'NO_RESULT', message: 'Pinduoduo API returned no product for this goodsSign.' };
  }
  return { ok: true, items: details.map(normalize) };
}

function normalize(g) {
  const price = g.min_group_price != null ? Number(g.min_group_price) / 100
    : (g.min_normal_price != null ? Number(g.min_normal_price) / 100 : null);
  return {
    platform: 'pinduoduo',
    product_id: g.goods_sign || null,
    title: g.goods_name || null,
    price: Number.isFinite(price) ? price : null,
    image_url: (g.goods_image_url || (Array.isArray(g.goods_gallery_urls) && g.goods_gallery_urls[0])) || null,
    category: g.category_name || null,
    source: 'pdd-jinbao',
    demo: false,
    raw: g,
  };
}

module.exports = { getGoodsDetail, normalize, signPdd, configured, ENDPOINT };
