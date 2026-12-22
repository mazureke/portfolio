// Emilie's cuts and fixes for the newsletter letters (step 3, decided Dec 21–22, 2026), stored encrypted.
//
// Why encrypted: the fixes hold bits of the letters' words (old → new), and this repo is public on GitHub,
// where letter text must never appear. The readable record lives in her Ghostwriter project
// (claude/newsletter/letter-cuts-dec-2026.md).
//
// The key comes from KIT_API_KEY (her Vercel setting) through a one-way hash, so nothing new to set up.
// To change the edits: POST the new edits JSON to /api/letters-seal on a deploy that has the same Kit key,
// and paste the answer into SEALED below. If she makes a new Kit key, re-seal the same JSON.
//
// Shape once opened: { "<slug>": { cut: [[first, last]], fix: [[block, old, new]], unlink: [[block, hrefStart]],
//   relink: [[block, hrefStart, newHref]] }, _off: ["<slug>", …] (letters left off the site) }

const crypto = require('crypto');

const SEALED = '';

function key() {
  const k = process.env.KIT_API_KEY;
  if (!k) return null;
  return crypto.createHmac('sha256', k).update('dandydesign letter edits v1').digest();
}

function seal(obj) {
  const k = key();
  if (!k) throw new Error('no key');
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', k, iv);
  const ct = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()]);
  return 'v1.' + Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64');
}

function unseal(s) {
  const k = key();
  if (!k || !s || !s.startsWith('v1.')) return null;
  try {
    const buf = Buffer.from(s.slice(3), 'base64');
    const d = crypto.createDecipheriv('aes-256-gcm', k, buf.subarray(0, 12));
    d.setAuthTag(buf.subarray(12, 28));
    return JSON.parse(Buffer.concat([d.update(buf.subarray(28)), d.final()]).toString('utf8'));
  } catch (e) {
    return null;
  }
}

let opened;
let sealed = SEALED;
// Returns the edits, or null if they can't be opened (wrong Kit key). Letter pages then refuse to show
// letters at all, rather than show them with sponsor blocks and old offers still in.
function edits() {
  if (opened === undefined) opened = unseal(sealed);
  return opened;
}
function setSealed(s) { sealed = s; opened = undefined; } // tests only

module.exports = { edits, seal, setSealed };
