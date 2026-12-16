// POST /api/vault-check  { email, token, website }
// Called when someone presses "unlock the vault" in the Vault popup.
//   200 { status: 'open' }                              confirmed subscriber: open the Vault
//   200 { status: 'inbox', provider, poll }             new or unconfirmed: show "check your inbox"
//   400 { status: 'invalid' }                           not an email address
//   429 { status: 'slow' }                              too many tries from this visitor
//                                                       (8 per 10 min, or 3 per hour without a Cloudflare pass)

const v = require('./_vault');
// On previews only, say why something failed, to help testing. Never on the live site.
const why = r => (process.env.VERCEL_ENV === 'preview' ? { reason: r } : {});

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

  if (state === 'active') return v.send(res, 200, { status: 'open' });

  try {
    // New or previously unsubscribed people sign up through the form (Kit sends the confirm email).
    // Unconfirmed people already have their confirm email; Kit doesn't send another.
    if (state === null || state === 'none' || state === 'cancelled') await v.subscribeViaForm(email);
  } catch (e) {
    return v.send(res, 502, Object.assign({ status: 'error' }, why(String(e.message || e))));
  }

  const provider = await v.mailProvider(email);
  return v.send(res, 200, {
    status: 'inbox',
    provider,
    poll: v.makePollToken(email),
    returning: state === 'inactive'
  });
};
