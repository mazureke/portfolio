// The reader pass (Dec 22, 2026): the real lock for the newsletter letters.
//
// When Kit confirms an email (api/vault-check.js "open", or api/vault-status.js once the confirm button is
// pressed), the browser gets a signed cookie, em_pass. A letter page only sends the full letter to a browser
// that shows a valid pass; everyone else gets the opening paragraphs. The pass holds no email and no name:
// just when it was made, signed so it can't be faked. People who unsubscribe keep it (her call, Dec 22).
//
// The signing key comes from KIT_API_KEY (Emilie's Vercel setting) through a one-way hash, so there's no
// extra setting to add. If she ever makes a new Kit key, passes made before it stop working, and readers
// type their email once more.

const crypto = require('crypto');

const NAME = 'em_pass';
const MAX_AGE = 400 * 24 * 60 * 60; // browsers cap cookies at 400 days; every unlock renews it

function key() {
  const k = process.env.KIT_API_KEY;
  if (!k) return null;
  return crypto.createHmac('sha256', k).update('dandydesign reader pass v1').digest();
}

function sign(payload) {
  const k = key();
  if (!k) return null;
  return crypto.createHmac('sha256', k).update(payload).digest('base64url').slice(0, 32);
}

function make() {
  const payload = 'r1.' + Date.now().toString(36);
  const sig = sign(payload);
  return sig ? payload + '.' + sig : null;
}

function readCookie(req, name) {
  const all = String((req.headers && req.headers.cookie) || '');
  const m = all.match(new RegExp('(?:^|;\\s*)' + name + '=([^;]*)'));
  try { return m ? decodeURIComponent(m[1]) : null; } catch (e) { return null; } // a garbled cookie counts as no pass, never a crash
}

function valid(req) {
  const v = readCookie(req, NAME);
  if (!v) return false;
  const i = v.lastIndexOf('.');
  if (i < 0) return false;
  const payload = v.slice(0, i), sig = v.slice(i + 1), want = sign(payload);
  if (!want || sig.length !== want.length || !/^r1\.[0-9a-z]+$/.test(payload)) return false;
  return crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want));
}

// Adds the pass to a response (keeps any cookie already set on it)
function give(res) {
  const v = make();
  if (!v) return;
  const cookie = NAME + '=' + v + '; Path=/; Max-Age=' + MAX_AGE + '; HttpOnly; Secure; SameSite=Lax';
  const had = res.getHeader && res.getHeader('Set-Cookie');
  res.setHeader('Set-Cookie', had ? [].concat(had, cookie) : cookie);
}

module.exports = { valid, give, NAME };
