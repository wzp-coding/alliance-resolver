'use strict';
/**
 * lib/aggregator.js — Method B generic aggregator adapter (DISABLED BY DEFAULT).
 *
 * Method B (user-pasted fallback): buy a third-party data-aggregation
 * API (e.g. OneBound, 聚合数据, RapidAPI) and pass it a product URL;
 * it returns standard JSON. This file is ONLY a generic adapter
 * interface — it contains no provider URL, no provider key, and no
 * provider-specific mapping, because every provider differs.
 *
 * It is DISABLED unless ALL of these are set in the environment:
 *   AGGREGATOR_ENABLED=true
 *   AGGREGATOR_BASE_URL=https://<provider host>
 *   AGGREGATOR_API_KEY=<provider key>
 *   AGGREGATOR_PATH=/resolve            (default; provider-specific)
 * With any of them missing, resolve() returns AGGREGATOR_DISABLED
 * and nothing is called. No aggregator is ever called in tests.
 *
 * Risks to tell the user plainly (also in README.md):
 * - Stability: most aggregators wrap scraping of product pages, so
 *   they can break without warning when a platform changes its page,
 *   login wall or anti-bot rules. Method A (official alliance APIs)
 *   does not have this failure mode.
 * - Compliance: an aggregator is not the platform. Using it to fetch
 *   product data is not the same as using the platform's own official
 *   API, and its terms / the platform's terms may forbid it.
 * - Cost: usually pay-per-call (a few fen per call is typical, but
 *   verify the provider's current price before enabling it).
 * - Coverage: an aggregator may return a product the official
 *   alliance API would not, and vice versa. Never present aggregator
 *   output as official data; the response is labelled
 *   source:"aggregator-fallback".
 */
const https = require('https');
const http = require('http');

function configured(env) {
  return env.AGGREGATOR_ENABLED === 'true'
    && Boolean(env.AGGREGATOR_BASE_URL)
    && Boolean(env.AGGREGATOR_API_KEY);
}

function postJson(url, apiKey, payload) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const body = JSON.stringify(payload);
    const lib = u.protocol === 'https:' ? https : http;
    const req = lib.request({
      hostname: u.hostname, port: u.port || undefined, path: u.pathname + u.search, method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body),
        Authorization: `Bearer ${apiKey}`,
      },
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

/**
 * Generic call. The provider is expected to accept { url } and return
 * JSON with at least { title, price, image_url, category }. If the
 * provider's contract differs, adapt the mapping in normalize() and
 * document the provider name in AGGREGATOR_PROVIDER. Do NOT add a
 * provider here without the user choosing it.
 */
async function resolveViaAggregator(parsed, env) {
  if (!configured(env)) {
    return { ok: false, code: 'AGGREGATOR_DISABLED', message: 'Method B aggregator is disabled by default. Set AGGREGATOR_ENABLED=true, AGGREGATOR_BASE_URL and AGGREGATOR_API_KEY to enable it.' };
  }
  const path = env.AGGREGATOR_PATH || '/resolve';
  const base = env.AGGREGATOR_BASE_URL.replace(/\/$/, '');
  const { status, body } = await postJson(base + path, env.AGGREGATOR_API_KEY, { url: parsed.raw_url || parsed.short_url, platform: parsed.platform, product_id: parsed.product_id });
  let json;
  try { json = JSON.parse(body); } catch { return { ok: false, code: 'AGGREGATOR_BAD_RESPONSE', message: `Aggregator returned non-JSON (HTTP ${status}).` }; }
  if (status < 200 || status >= 300) {
    return { ok: false, code: 'AGGREGATOR_API_ERROR', message: json.message || `Aggregator error (HTTP ${status}).`, raw: json };
  }
  return {
    ok: true,
    item: {
      platform: parsed.platform,
      product_id: parsed.product_id || json.product_id || null,
      title: json.title || null,
      price: json.price != null ? Number(json.price) : null,
      image_url: json.image_url || json.image || null,
      category: json.category || null,
      source: 'aggregator-fallback',
      demo: false,
      provider: env.AGGREGATOR_PROVIDER || 'configured-aggregator',
      raw: json,
    },
  };
}

module.exports = { resolveViaAggregator, configured };
