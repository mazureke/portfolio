// POST /api/vault-status  { poll }
// Asked by the "check your inbox" step (every 15 seconds for 10 minutes, and by "I've confirmed").
// Only works with the short-lived pass vault-check handed out, so it can't be used to test other emails.
//   200 { status: 'open' }    they confirmed: open the Vault
//   200 { status: 'inbox' }   not yet
//   200 { status: 'wait' }    Kit asked us to slow down; try again later
//   401 { status: 'expired' } pass missing, wrong or older than 10 minutes

const v = require('./_vault');
const P = require('./_pass');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return v.send(res, 405, { status: 'method' });
  const body = req.body || {};
  const email = v.readPollToken(body.poll);
  if (!email) return v.send(res, 401, { status: 'expired' });
  if (v.tooMany('status:' + v.clientIp(req), 12, 60000)) return v.send(res, 200, { status: 'wait' });

  try {
    const state = await v.kitState(email);
    if (state === 'active') { P.give(res); return v.send(res, 200, { status: 'open', letter: await v.letterHtml(body.letter) }); } // the reader pass, see _pass.js
    return v.send(res, 200, { status: 'inbox' });
  } catch (e) {
    return v.send(res, 200, { status: 'wait' });
  }
};
