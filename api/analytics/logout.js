// POST /api/analytics/logout — ends the dashboard session on this browser.
const a = require('../_analytics');
const o = require('../_owner');

module.exports = async (req, res) => {
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return a.send(res, 405); }
  if (!a.sameOrigin(req)) return a.send(res, 403);
  const q = a.getRunner();
  if (q) { try { await o.endSession(q, req, res); } catch (e) { console.error('analytics logout failed:', e.message); } }
  return a.send(res, 204);
};
