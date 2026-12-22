// POST /api/letters-seal  { edits }  →  { sealed }
// Encrypts a new version of the letter edits with this deploy's key (see api/_letter-edits.js).
// It only locks things up: it can't open anything, and what it returns does nothing until someone with
// access to the repo pastes it into api/_letter-edits.js. Not linked from anywhere.

const LE = require('./_letter-edits');

module.exports = (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  // Only needed while editing letters, so it's off on the live site: seal on a staging deploy (same key)
  if (process.env.VERCEL_ENV === 'production') { res.statusCode = 404; return res.end('{"status":"off"}'); }
  if (req.method !== 'POST') { res.statusCode = 405; return res.end('{"status":"method"}'); }
  const body = req.body || {};
  const ed = body.edits;
  if (!ed || typeof ed !== 'object' || JSON.stringify(ed).length > 60000) { res.statusCode = 400; return res.end('{"status":"invalid"}'); }
  try {
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ sealed: LE.seal(ed) }));
  } catch (e) {
    res.statusCode = 500; res.end('{"status":"error"}');
  }
};
