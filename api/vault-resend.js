// POST /api/vault-resend  { poll }
// "send me a new confirm email" (Emilie, Dec 22, 2026): for someone who signed up before but never confirmed.
// Only works with the short-lived pass vault-check handed out for that one email, so it can't be used to email strangers.
//   200 { status: 'sent' }     Kit is sending it
//   200 { status: 'used' }     they've already had their one new email (Kit sends one per form)
//   200 { status: 'open' }     they confirmed in the meantime: the popup's own check lets them in
//   401 { status: 'expired' }  pass missing, wrong or older than 10 minutes
//   429 { status: 'slow' }     more than 3 in an hour from this visitor
//   502 { status: 'error' }    Kit didn't answer

const v = require('./_vault');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return v.send(res, 405, { status: 'method' });
  const email = v.readPollToken((req.body || {}).poll);
  if (!email) return v.send(res, 401, { status: 'expired' });
  if (v.tooMany('resend:' + v.clientIp(req), 3, 60 * 60000)) return v.send(res, 429, { status: 'slow' });
  try {
    const state = await v.kitState(email);
    if (state === 'active') return v.send(res, 200, { status: 'open' });
    if (state !== 'inactive') return v.send(res, 502, { status: 'error' });
    return v.send(res, 200, { status: await v.resendConfirm(email) });
  } catch (e) {
    console.error('vault-resend failed:', e.message || e);
    return v.send(res, 502, { status: 'error' });
  }
};
