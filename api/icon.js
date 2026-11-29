'use strict';
const { icon, SIZES } = require('../lib/icon');
module.exports = (req, res) => {
  const size = Number(new URL(req.url, 'http://x').searchParams.get('size'));
  if (!SIZES.includes(size)) { res.statusCode = 404; return res.end('Not found'); }
  res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' });
  res.end(icon(size));
};
