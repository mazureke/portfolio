// POST /api/analytics/collect  — public, write-only. Sent by /track.js.
//   { v: 1, sid, ref?, us?, uc?, vn?, vp?, via?, it?, events: [{ id, kind: 'page', path, activeMs, scroll }
//                                            | { id, kind: 'click', path, label, host? | to? }
//                                            | { id, kind: 'vault', path, label: step, target?: detail }] }
//   204  accepted (or quietly dropped: Do Not Track / Global Privacy Control, no database yet)
//   400  malformed batch      403  not from this site      405  not a POST      429  too many
// Never returns analytics data.

const a = require('../_analytics');

module.exports = async (req, res) => {
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return a.send(res, 405); }
  if (!a.sameOrigin(req)) return a.send(res, 403);
  if (a.optedOut(req)) return a.send(res, 204);

  const length = Number(req.headers['content-length'] || 0);
  if (length > a.MAX_BODY_BYTES) return a.send(res, 400);
  if (a.tooMany('collect:' + a.clientIp(req), 90, 10 * 60000)) return a.send(res, 429);

  const { batch, error } = a.parseBatch(req.body);
  if (!batch) return a.send(res, 400, { error });

  const q = a.getRunner();
  if (!q) return a.send(res, 204); // no database configured (e.g. a local preview): drop quietly

  try {
    await a.ensureSchema(q);
    const ctx = a.context(req);
    if (batch.check) ctx.env = 'check'; // the daily self-check (api/analytics/check.js): kept out of every report
    await a.record(q, batch, ctx);
    try { await a.maybePrune(q); } catch (e) { console.error('analytics prune failed:', e.message); }
  } catch (e) {
    console.error('analytics collect failed:', e.message);
    return a.send(res, 204); // the visitor's page never depends on analytics
  }
  return a.send(res, 204);
};
