'use strict';
/**
 * api/health.js — Vercel Serverless Function for GET /health.
 * Same response shape as server.js GET /health, so the wardrobe
 * 商品解析 panel can use either backend with the same code.
 * No card is needed for a Vercel Hobby (free) project.
 */
const taobao = require('../lib/taobao');
const pdd = require('../lib/pdd');
const aggregator = require('../lib/aggregator');

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

module.exports = (req, res) => {
  Object.entries(CORS_HEADERS).forEach(([k, v]) => res.setHeader(k, v));
  if (req.method === 'OPTIONS') return res.status(204).end();
  const env = process.env;
  return res.status(200).json({
    ok: true,
    configured: {
      taobao: taobao.configured(env),
      pdd: pdd.configured(env),
      aggregator: aggregator.configured(env),
    },
    demo_mode: !taobao.configured(env) && !pdd.configured(env),
  });
};
