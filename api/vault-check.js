// POST /api/vault-check  { email, token, website }
// Called when someone presses "unlock" in the Vault popup.
//   200 { status: 'open', letter? }                     confirmed subscriber: open the Vault (letter: see letterHtml in _vault.js)
//   200 { status: 'inbox', provider, poll }             new or unconfirmed: show "check your inbox"
//   200 { status: 'undeliverable' }                     Kit can't email this address (bounced, or marked as spam)
//   400 { status: 'invalid' }                           not an email address
//   429 { status: 'slow' }                              too many tries from this visitor
//                                                       (8 per 10 min, or 3 per hour without a Cloudflare pass)

const v = require('./_vault');
const P = require('./_pass');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return v.send(res, 405, { status: 'method' });
  const body = req.body || {};
  const ip = v.clientIp(req);

  // Hidden trap field: people never see it, simple bots fill it in. Pretend it worked.
  if (body.website) return v.send(res, 200, { status: 'inbox', provider: null, poll: null });

  if (v.tooMany('check:' + ip, 8, 10 * 60000)) return v.send(res, 429, { status: 'slow' });

  const email = v.cleanEmail(body.email);
  if (!email) return v.send(res, 400, { status: 'invalid' });

  // No pass from Cloudflare (it wasn't sure about this visitor): let them through, but with a much
  // stricter limit. The trap field above and Kit's double opt-in still keep fakes off the list.
  const verified = await v.verifyTurnstile(body.token, ip);
  if (!verified && v.tooMany('unverified:' + ip, 3, 60 * 60000)) return v.send(res, 429, { status: 'slow' });

  let state = null;
  try {
    state = await v.kitState(email);
  } catch (e) {
    state = null; // Kit didn't answer: fall through to "check your inbox"
  }

  // Confirmed: open, and hand this browser the reader pass for the letters (the real lock, Dec 22)
  if (state === 'active') { P.give(res); return v.send(res, 200, { status: 'open', letter: await v.letterHtml(body.letter) }); }

  // Kit won't send to these, so "check your inbox" would never come true (Emilie, Dec 22, 2026)
  if (state === 'bounced' || state === 'complained') return v.send(res, 200, { status: 'undeliverable' });

  try {
    // New or previously unsubscribed people sign up through the form (Kit sends the confirm email).
    // Unconfirmed people already have their confirm email; the popup offers a new one (api/vault-resend.js).
    if (state === null || state === 'none' || state === 'cancelled') await v.subscribeViaForm(email);
  } catch (e) {
    console.error('vault-check signup failed:', e.message || e);
    return v.send(res, 502, { status: 'error' });
  }

  const provider = await v.mailProvider(email);
  return v.send(res, 200, {
    status: 'inbox',
    provider,
    poll: v.makePollToken(email),
    returning: state === 'inactive'
  });
};
