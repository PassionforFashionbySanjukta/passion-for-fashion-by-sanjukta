'use strict';

/**
 * Vercel Serverless Function entrypoint for PassionforFashionbySanjukta.
 * Reuses the exact unified REST API handler from backend/server.js.
 */
const { requestHandler } = require('../backend/server.js');

module.exports = (req, res) => {
  return requestHandler(req, res);
};
