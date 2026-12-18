// POST /api/analytics/login  { credential }  — the ID token from "Sign in with Google" on /analytics.
//   204 signed in (cookie set)   401 not the owner or a bad token   403 not from this site
const a = require('../_analytics');
const o = require('../_owner');

module.exports = async (req, res) => {
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return a.send(res, 405); }
  if (!a.sameOrigin(req)) return a.send(res, 403);
  if (a.tooMany('login:' + a.clientIp(req), 10, 10 * 60000)) return a.send(res, 429);

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = null; } }
  const q = a.getRunner();
  if (!q) return a.send(res, 503, { error: 'no database' });

  let result;
  try { result = await o.verifyGoogleToken(body && body.credential); }
  catch (e) { console.error('analytics login check failed:', e.message); return a.send(res, 503, { error: 'google' }); }
  if (!result.claims) return a.send(res, 401, { error: result.error === 'not owner' ? 'not owner' : 'invalid' });

  await a.ensureSchema(q);
  await o.startSession(q, req, res);
  return a.send(res, 204);
};
