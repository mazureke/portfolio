// GET /api/analytics/check  — the daily tracking self-check. Vercel's scheduler calls it at 6:00 am
// Alberta Time (vercel.json "crons"). It doesn't depend on visitors, so a quiet day never looks broken:
//   1. every public page still loads /track.js
//   2. /track.js itself still serves the counter
//   3. a test visit sent to the collector reaches the database (stored as env 'check', never counted)
// The result is kept in analytics_meta ('last_check:<env>') and shown on backstage. Runs at most once an hour;
// calls in between return the saved result. Returns no visitor data.
const crypto = require('crypto');
const a = require('../_analytics');

// Every public page with the counter. Add new pages here too (CLAUDE.md: track.js goes on every public page).
const PAGES = ['/', '/about/', '/community/', '/resources/', '/ux-portfolios/', '/claude-skills/',
  '/case-study-to-presentation/', '/barstool/', '/proposify/', '/veerum/', '/max-retail/', '/links/',
  '/subscribe/', '/thanks/', '/privacy/'];

function baseUrl(req) {
  if (process.env.VERCEL_ENV === 'production') return 'https://dandydesign.ca';
  return 'https://' + String(req.headers.host || 'localhost');
}

// Staging and the live site share one database, so each keeps its own result.
const keyFor = env => 'last_check:' + (env || process.env.VERCEL_ENV || 'development');

async function readCheck(q, env) {
  const rows = await q(`SELECT value FROM analytics_meta WHERE key = $1`, [keyFor(env)]);
  try { return rows[0] ? JSON.parse(rows[0].value) : null; } catch (e) { return null; }
}

async function runCheck(q, base, fetchFn) {
  const problems = [];
  // 1 and 2: pages and the script, fetched like a visitor would.
  await Promise.all(PAGES.map(async path => {
    try {
      const r = await fetchFn(base + path, { headers: { 'user-agent': 'dandydesign-tracking-check' } });
      const html = r.ok ? await r.text() : '';
      if (!r.ok) problems.push(path + ' didn\u2019t load (' + r.status + ')');
      else if (!/<script[^>]+src="\/track\.js"/.test(html)) problems.push('the counter is missing from ' + path);
    } catch (e) { problems.push(path + ' didn\u2019t load'); }
  }));
  try {
    const r = await fetchFn(base + '/track.js');
    const js = r.ok ? await r.text() : '';
    if (!r.ok || js.indexOf('/api/analytics/collect') < 0) problems.push('the counter script didn\u2019t load');
  } catch (e) { problems.push('the counter script didn\u2019t load'); }

  // 3: a test visit through the real collector, then confirm it was stored.
  const sid = 'check' + crypto.randomBytes(12).toString('hex');
  try {
    const r = await fetchFn(base + '/api/analytics/collect', {
      method: 'POST',
      headers: { 'content-type': 'text/plain', origin: base, 'sec-fetch-site': 'same-origin', 'user-agent': 'dandydesign-tracking-check' },
      body: JSON.stringify({ v: 1, sid, check: true, events: [{ id: sid + 'p', kind: 'page', path: '/', activeMs: 0, scroll: 0 }] })
    });
    if (r.status !== 204) problems.push('the collector refused the test visit (' + r.status + ')');
    else {
      const rows = await q(`SELECT 1 FROM analytics_events WHERE session_id = $1 AND env = 'check'`, [sid]);
      if (!rows.length) problems.push('the test visit didn\u2019t reach the database');
    }
  } catch (e) { problems.push('the collector didn\u2019t answer'); }

  // Keep only a week of test visits.
  await q(`DELETE FROM analytics_events WHERE env = 'check' AND created_at < now() - interval '7 days'`);
  await q(`DELETE FROM analytics_sessions WHERE env = 'check' AND last_seen_at < now() - interval '7 days'`);

  problems.sort();
  return { at: new Date().toISOString(), ok: problems.length === 0, problems };
}

async function handler(req, res, fetchFn) {
  if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return a.send(res, 405); }
  const q = a.getRunner();
  if (!q) return a.send(res, 503, { error: 'no database' });
  // Staging sits behind Vercel's login (Deployment Protection), so the server can't load its pages:
  // the check only runs on the live site. Backstage on staging says so.
  if (process.env.VERCEL && process.env.VERCEL_ENV !== 'production') return a.send(res, 200, { ok: null, liveOnly: true });
  try {
    await a.ensureSchema(q);
    const last = await readCheck(q);
    if (last && Date.now() - Date.parse(last.at) < 3600000) return a.send(res, 200, { ok: last.ok, at: last.at, saved: true });
    const result = await runCheck(q, baseUrl(req), fetchFn || fetch);
    await q(`INSERT INTO analytics_meta (key, value) VALUES ($1, $2)
             ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`, [keyFor(), JSON.stringify(result)]);
    if (!result.ok) console.error('tracking check failed:', result.problems.join('; '));
    return a.send(res, 200, { ok: result.ok, at: result.at }); // problems are shown on backstage only
  } catch (e) {
    console.error('tracking check crashed:', e.message);
    return a.send(res, 500, { error: 'check' });
  }
}

module.exports = (req, res) => handler(req, res);
module.exports.handler = handler;
module.exports.readCheck = readCheck;
module.exports.PAGES = PAGES;
