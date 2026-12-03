'use strict';
/**
* lib/parse.js — share-text / link parser (no network, no scraping).
*
* Input: a whole share text pasted/copied from a shopping App, e.g.
* "https://e.tb.cn/h.jKbPGLm?tk=bVXD6iQzXsT CZ005 SENMA/森马官方旗舰老爹鞋男"
* Output: { platform, product_id, goods_id, tk, short_url, raw_url,
* title_from_share_text, needs_resolution, error}
*
* Verified facts used in the tests (do NOT extend them):
* - The Semir share text above contains a Taobao short link, tk
* bVXD6iQzXsT and the fragment "CZ005 SENMA/森马官方旗舰老爹鞋男".
* It contains NO numeric product id and NO price. The numeric id
* 1100817610956 was only learned from a live browser redirect of
* that short link, not from the text itself — so the parser must
* NOT claim to extract 1100817610956 from the short link alone.
* A short link therefore returns needs_resolution=true.
*/

function firstUrl(text) {
const m = String(text || '').match(/https?:\/\/[^\s"'<>]+/);
return m? m[0].replace(/[),.;]+$/, ''): null;
}

function queryParam(url, name) {
try {
return new URL(url).searchParams.get(name);
} catch {
return null;
}
}

function parseShare(input) {
const text = String(input || '').trim();
if (!text) return { platform: null, product_id: null, error: 'EMPTY_INPUT'};

const url = firstUrl(text);
// Title fragment: whatever non-URL text remains after removing the URL.
const titleFromShareText = url
? text.replace(url, '').replace(/]*】/g, '').trim() || null
: text || null;

const tkMatch = text.match(/[?&]tk=([A-Za-z0-9]+)/) || text.match(/￥([A-Za-z0-9]+)￥/);
const tk = tkMatch? tkMatch[1]: null;

if (!url) {
// Bare 淘口令 with no link at all.
if (tk) return { platform: 'taobao', product_id: null, goods_id: null, tk, short_url: null, raw_url: null, title_from_share_text: titleFromShareText, needs_resolution: true, error: 'SHORT_LINK_NO_ID'};
return { platform: null, product_id: null, error: 'NO_URL_FOUND'};
}

const host = (() => { try { return new URL(url).hostname.toLowerCase();} catch { return '';}})();

// --- Taobao / Tmall -------------------------------------------------
if (host.endsWith('taobao.com') || host.endsWith('tmall.com') || host === 'e.tb.cn' || host.endsWith('.tb.cn')) {
const id = queryParam(url, 'id');
if (id && /^\d+$/.test(id)) {
return { platform: 'taobao', product_id: id, goods_id: null, tk, short_url: null, raw_url: url, title_from_share_text: titleFromShareText, needs_resolution: false, error: null};
}
// Short link (e.tb.cn/h.xxx?tk=...) carries no numeric id.
return { platform: 'taobao', product_id: null, goods_id: null, tk, short_url: url, raw_url: url, title_from_share_text: titleFromShareText, needs_resolution: true, error: 'SHORT_LINK_NO_ID'};
}

// --- Pinduoduo ------------------------------------------------------
if (host.includes('pinduoduo.com') || host.includes('yangkeduo.com') || host.includes('pdd.')) {
const goodsId = queryParam(url, 'goods_id') || queryParam(url, 'goodsId');
if (goodsId && /^\d+$/.test(goodsId)) {
// goodsSign is NOT in the link; the official detail API needs it.
return { platform: 'pinduoduo', product_id: null, goods_id: goodsId, goods_sign: null, tk, short_url: null, raw_url: url, title_from_share_text: titleFromShareText, needs_resolution: true, error: 'PDD_GOODS_SIGN_REQUIRED'};
}
return { platform: 'pinduoduo', product_id: null, goods_id: null, tk, short_url: url, raw_url: url, title_from_share_text: titleFromShareText, needs_resolution: true, error: 'PDD_NO_GOODS_ID'};
}

// --- Douyin (haohuo / jinritemai / douyin) --------------------------
if (host.includes('douyin.com') || host.includes('jinritemai.com') || host.includes('haohuo.')) {
const id = queryParam(url, 'id') || queryParam(url, 'product_id');
const pathId = url.match(/\/(?:product|item2?)\/(\d{10,})/);
const productId = (id && /^\d+$/.test(id))? id: (pathId? pathId[1]: null);
return { platform: 'douyin', product_id: productId, goods_id: null, tk, short_url: null, raw_url: url, title_from_share_text: titleFromShareText, needs_resolution: false, error: null};
}

return { platform: 'unknown', product_id: null, goods_id: null, tk, short_url: null, raw_url: url, title_from_share_text: titleFromShareText, needs_resolution: true, error: 'UNKNOWN_PLATFORM'};
}

module.exports = { parseShare};
