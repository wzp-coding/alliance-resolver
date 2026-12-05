'use strict';
/**
 * api/resolve.js — Vercel Serverless Function for POST /resolve.
 * Reuses handleResolve from server.js, so the Taobao / Pinduoduo /
 * Douyin logic, demo mode and error codes are identical to the
 * long-running server. The server file is required only for its
 * exported handler; it does not listen on a port when required
 * (it listens only when run directly as `node server.js`).
 * Vercel parses a JSON body into req.body automatically; a raw
 * string body is parsed here as a fallback.
 */
const { handleResolve } = require('../server');

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

module.exports = async (req, res) => {
  Object.entries(CORS_HEADERS).forEach(([k, v]) => res.setHeader(k, v));
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, code: 'METHOD_NOT_ALLOWED', message: 'Use POST /resolve with JSON body { "url": "..." } or { "text": "..." }.' });
  }
  let payload = req.body || {};
  if (typeof payload === 'string') {
    try { payload = JSON.parse(payload || '{}'); } catch {
      return res.status(400).json({ ok: false, code: 'BAD_JSON', message: 'Body must be JSON: { "url": "..." } or { "text": "..." }.' });
    }
  }
  try {
    const out = await handleResolve(payload);
    return res.status(out.status).json(out.body);
  } catch (e) {
    return res.status(500).json({ ok: false, code: 'INTERNAL_ERROR', message: String((e && e.message) || e) });
  }
};
