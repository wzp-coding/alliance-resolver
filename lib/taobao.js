'use strict';
/**
 * lib/taobao.js — Taobao Alliance (Alimama) product-detail client.
 *
 * Official interface: taobao.tbk.item.info.get
 *   "淘宝客-公用-淘宝客商品详情查询(简版)", free API, no user
 *   authorisation (no sessionKey) required, app_key + HMAC-MD5 signing.
 *   Endpoint: https://eco.taobao.com/router/rest
 *   Request param: num_iids (comma-separated, max 40), platform 1=PC / 2=wireless.
 *   Response: tbk_item_info_get_response.results.n_tbk_item[] with
 *   num_iid, title, pict_url, zk_final_price, reserve_price, volume, etc.
 *
 * Prerequisites the USER must do themselves (real-name enrolment,
 * the assistant cannot do it for them):
 *   1. Register on open.taobao.com, create a Taobao-Ke (淘宝客) app.
 *   2. Join Taobao Alliance (淘宝联盟) and bind a promotion slot PID
 *      (mm_site_adzone format) to the app.
 *   3. Request permission for taobao.tbk.item.info.get.
 *   4. Put TAOBAO_APP_KEY / TAOBAO_APP_SECRET / TAOBAO_PID in env.
 *
 * What this API returns: product info ONLY (title, main image, price,
 * category). It does NOT return purchase history, and it does NOT tell
 * you which colour/size the user bought. The wardrobe must still ask
 * the user to confirm colour/size on import.
 */
const crypto = require('crypto');
const https = require('https');

const ENDPOINT = 'https://eco.taobao.com/router/rest';

function signTop(params, secret) {
  // TOP signing: MD5( secret + sorted(key+value...) + secret ), uppercase hex.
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
  return Boolean(env.TAOBAO_APP_KEY && env.TAOBAO_APP_SECRET);
}

async function getItemInfo(numIids, env) {
  if (!configured(env)) {
    return { ok: false, code: 'TAOBAO_NOT_CONFIGURED', message: 'TAOBAO_APP_KEY / TAOBAO_APP_SECRET are not set in the environment. Running in demo mode; no real API call was made.' };
  }
  const ids = Array.isArray(numIids) ? numIids : [numIids];
  if (ids.length === 0 || ids.length > 40) {
    return { ok: false, code: 'BAD_NUM_IIDS', message: 'num_iids must contain 1–40 product ids.' };
  }
  const params = {
    method: 'taobao.tbk.item.info.get',
    app_key: env.TAOBAO_APP_KEY,
    format: 'json',
    v: '2.0',
    sign_method: 'md5',
    timestamp: new Date().toISOString().replace('T', ' ').slice(0, 19),
    num_iids: ids.join(','),
    platform: env.TAOBAO_PLATFORM || '2',
  };
  params.sign = signTop(params, env.TAOBAO_APP_SECRET);
  const body = new URLSearchParams(params).toString();
  const { status, body: raw } = await postForm(ENDPOINT, body);
  let json;
  try { json = JSON.parse(raw); } catch { return { ok: false, code: 'BAD_RESPONSE', message: `Taobao API returned non-JSON (HTTP ${status}).`, raw: raw.slice(0, 500) }; }
  if (json.error_response) {
    return { ok: false, code: 'TAOBAO_API_ERROR', message: json.error_response.sub_msg || json.error_response.msg || 'Taobao API error', raw: json.error_response };
  }
  const items = (json.tbk_item_info_get_response && json.tbk_item_info_get_response.results && json.tbk_item_info_get_response.results.n_tbk_item) || [];
  if (items.length === 0) {
    return { ok: false, code: 'NO_RESULT', message: 'Taobao API returned no item for this id (error 50001: 无结果). The product may not be in the Taobao-Ke catalogue, or the id is wrong.' };
  }
  return { ok: true, items: items.map(normalize) };
}

function normalize(item) {
  // zk_final_price is the discounted price; reserve_price is the original.
  const price = item.zk_final_price != null ? Number(item.zk_final_price)
    : (item.reserve_price != null ? Number(item.reserve_price) : null);
  return {
    platform: 'taobao',
    product_id: String(item.num_iid),
    title: item.title || null,
    price: Number.isFinite(price) ? price : null,
    image_url: item.pict_url || null,
    category: item.cat_name || item.category_name || null,
    source: 'taobao-alliance',
    demo: false,
    raw: item,
  };
}

module.exports = { getItemInfo, normalize, signTop, configured, ENDPOINT };
