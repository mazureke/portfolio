// POST /api/letter-pass  { token }
// For browsers that unlocked the vault before the letters' real lock (Dec 22, 2026, her call): vault.js sees the
// browser's vault note on a letter page, runs the invisible Cloudflare check, and sends its pass here. A real
// person's browser gets the reader pass (api/_pass.js) and the letter reloads in full; scrapers and AI tools that
// copy pages get nothing. The vault note itself can't be checked by the server, so this is as strong as the vault's
// own lock, not Kit's.
//   200 { status: 'open' }   pass given
//   403 { status: 'check' }  no Cloudflare pass: the page shows the email card instead
//   429 { status: 'slow' }   too many tries from this visitor

const v = require('./_vault');
const P = require('./_pass');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return v.send(res, 405, { status: 'method' });
  const ip = v.clientIp(req);
  if (v.tooMany('letter-pass:' + ip, 10, 10 * 60000)) return v.send(res, 429, { status: 'slow' });
  const body = req.body || {};
  if (!(await v.verifyTurnstile(body.token, ip))) return v.send(res, 403, { status: 'check' });
  P.give(res);
  return v.send(res, 200, { status: 'open', letter: await v.letterHtml(body.letter) });
};
