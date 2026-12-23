// GET /api/analytics/newsletter?period=7&from=&to=   owner only (signed-in cookie)
//   200 { connected, subscribers: { total, newInPeriod, unsubscribed, unit, chartLabel, buckets: [{ from, to, new, gone, total }] },
//         letters: [{ id, subject, sentAt, recipients, openRate, clickRate, unsubRate }], usual: { openRate, clickRate, unsubRate, of } }
// GET /api/analytics/newsletter?letter=<broadcast id>
//   200 { links: [{ url, clicks }], visits }  — one letter's most-clicked links, and site visits tagged with it
// The backstage newsletter tab (her picks, Dec 21, 2026: Kit's subscriber chart, then the letters table with
// "vs your usual"). Everything comes from Kit's API (aggregates only, nothing about any one subscriber), cached
// in analytics_meta so a page load doesn't call Kit every time.
const a = require('../_analytics');
const o = require('../_owner');
const { helpers: h } = require('./report');

const KIT = 'https://api.kit.com/v4';
const LETTERS = 12; // "your usual" is the average of the latest 12 letters

// Kit GET with a cache: a day for windows that ended before today, 10 minutes for anything that includes today.
const kitFetch = async path => {
  const r = await fetch(KIT + path, { headers: { 'X-Kit-Api-Key': process.env.KIT_API_KEY, Accept: 'application/json' } });
  if (!r.ok) throw new Error('kit ' + path.split('?')[0] + ' ' + r.status);
  return r.json();
};
const kitGet = (q, path, fresh) => cached(q, 'kit:' + path, fresh, () => kitFetch(path));
async function cached(q, key, fresh, load) {
  const ttl = fresh ? 600000 : 86400000;
  try {
    const rows = await q(`SELECT value FROM analytics_meta WHERE key = $1`, [key]);
    const hit = rows[0] && JSON.parse(rows[0].value);
    if (hit && Date.now() - hit.at < ttl) return hit.body;
  } catch (e) {}
  const body = await load();
  try {
    await q(`INSERT INTO analytics_meta (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
      [key, JSON.stringify({ at: Date.now(), body })]);
  } catch (e) {}
  return body;
}
const growth = (q, from, to, today) => kitGet(q, '/account/growth_stats?starting=' + from + '&ending=' + to, to >= today)
  .then(b => { const s = (b && b.stats) || {}; // Kit sends people who left as a negative number (-44): kept as a plain count here
    return { new: s.new_subscribers || 0, gone: Math.abs(s.cancellations || 0), total: s.subscribers || 0 }; });

// Emilie's own test sign-ups (howdy+something@dandydesign.ca) aren't readers, so they're left out of joined and unsubscribed
// (Dec 23, 2026: 7 of the unsubscribes in the vault's first week were tests).
const isTest = s => /@dandydesign\.ca$/i.test(s.email_address || '');
const TESTS_SINCE = '2026-12-01'; // the vault's sign-up form, and the tests, began in December 2026
const localDay = iso => new Date(iso).toLocaleDateString('en-CA', { timeZone: h.TZ });
async function subscribers(path) {
  const out = [];
  for (let page = 0, cursor = ''; page < 5; page++) {
    const b = await kitFetch('/subscribers?per_page=1000&' + path + cursor);
    out.push(...(b.subscribers || []));
    if (!(b.pagination && b.pagination.has_next_page)) break;
    cursor = '&after=' + encodeURIComponent(b.pagination.end_cursor);
  }
  return out;
}
// Where a subscriber signed up, from what Kit recorded when they joined: [group, name inside it]. Never a guess.
function joinedFrom(t) {
  if (!t) return ['not recorded'];
  let host = ''; try { host = new URL(t.referrer).hostname; } catch (e) {}
  if (t.source_type === 'creator_network_referral') return ['recommended by another newsletter', t.source_name || 'name not recorded'];
  // vault-check.js signs people up through Kit's API, for the vault and the locked newsletters alike
  if (t.source_type === 'api_subscription') return t.source_mechanism === 'direct_api_call' ? ['unlocking the vault or a newsletter'] : ['added by an app', t.source_name || null];
  if (/(^|\.)kit\.com$/.test(host) || t.source_mechanism === 'newsletter') return ['your Kit page'];
  if (host === 'subscribe.dandydesign.ca') return ['your subscribe page'];
  if (/(^|\.)dandydesign\.ca$/.test(host)) return ['a sign-up form on dandydesign.ca'];
  if (t.source_type === 'manual') return ['added by you'];
  return ['not recorded'];
}
// Who joined in a window and from where, with tests counted apart. Only day counts and source names are cached: no emails.
const joiners = (q, from, to, today) => cached(q, 'kit_joined:' + from + ':' + to, to >= today, async () => {
  const groups = {}, tests = {};
  const list = await subscribers('status=all&include=attribution&created_after=' + h.addDays(from, -1) + '&created_before=' + h.addDays(to, 2));
  list.forEach(s => {
    const d = localDay(s.created_at);
    if (s.state === 'inactive' || d < from || d > to) return; // not confirmed yet, or outside the window
    if (isTest(s)) { tests[d] = (tests[d] || 0) + 1; return; }
    const [g, kid] = joinedFrom(s.attribution), x = groups[g] = groups[g] || { name: g, n: 0, kids: {} };
    x.n++; if (kid) x.kids[kid] = (x.kids[kid] || 0) + 1;
  });
  const byN = (x, y) => y.n - x.n;
  return { tests, sources: Object.values(groups).map(g => ({ name: g.name, n: g.n, kids: Object.keys(g.kids).map(k => ({ name: k, n: g.kids[k] })).sort(byN) })).sort(byN) };
});
const testLeavers = q => cached(q, 'kit_tests_left', true, async () => {
  const days = {};
  (await subscribers('status=cancelled&include=canceled_at&created_after=' + TESTS_SINCE)).filter(isTest)
    .forEach(s => { if (s.canceled_at) { const d = localDay(s.canceled_at); days[d] = (days[d] || 0) + 1; } });
  return days;
});
const inWindow = (days, from, to) => Object.keys(days).reduce((t, d) => t + (d >= from && d <= to ? days[d] : 0), 0);

// A few calls at a time, so a long chart stays under Kit's rate limit.
async function inBatches(items, n, fn) {
  const out = [];
  for (let i = 0; i < items.length; i += n) out.push(...await Promise.all(items.slice(i, i + n).map(fn)));
  return out;
}

// Chart buckets for the period, grouped the way the main chart groups visits: days up to a month, weeks
// (counted back from the last day, so the latest is whole) up to 3 months, months beyond. A one-day period
// shows the 7 days that end on it, since one bar tells you nothing.
function bucketsFor(start, end) {
  let days = h.daysBetween(start, end) + 1, from = start, label = null;
  if (days === 1) { from = h.addDays(end, -6); days = 7; label = 'the 7 days to ' + end; }
  const out = [];
  if (days <= 31) for (let d = from; d <= end; d = h.addDays(d, 1)) out.push({ from: d, to: d });
  else if (days <= 92) for (let t = end; t >= from; t = h.addDays(t, -7)) { const f = h.addDays(t, -6); out.unshift({ from: f < from ? from : f, to: t }); }
  else {
    let m = from.slice(0, 8) + '01';
    while (m <= end) {
      const next = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 1)).toISOString().slice(0, 10);
      const last = h.addDays(next, -1);
      out.push({ from: m < from ? from : m, to: last > end ? end : last });
      m = next;
    }
  }
  return { unit: days <= 31 ? 'day' : days <= 92 ? 'week' : 'month', from, label, buckets: out };
}
const round1 = x => Math.round(x * 10) / 10;
// Links lose their query and hash (a vault link carries its unlock key), so only the page is shown.
const noQuery = u => { try { const x = new URL(String(u)); return x.origin + x.pathname; } catch (e) { return ''; } };

module.exports = async (req, res) => {
  if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return a.send(res, 405); }
  const q = a.getRunner();
  if (!q) return a.send(res, 503, { error: 'no database' });
  try { await a.ensureSchema(q); } catch (e) { console.error('analytics schema failed:', e.message); return a.send(res, 503, { error: 'database' }); }
  if (!(await o.isOwner(q, req))) return a.send(res, 401, { error: 'sign in' });
  if (!process.env.KIT_API_KEY) return a.send(res, 200, { connected: false });

  const url = new URL(req.url, 'http://x');
  // Staging reads the live site's real numbers too (her call, Dec 22, 2026: enough real data now); ?env=preview shows staging's own test visits.
  const env = /^(production|preview)$/.test(process.env.VERCEL_ENV || '') ? 'production' : (process.env.VERCEL_ENV || 'development');

  // one letter: its most-clicked links, and visits to the site that Kit's link tags say came from it
  const letter = url.searchParams.get('letter');
  if (letter != null) {
    if (!/^\d{1,12}$/.test(letter)) return a.send(res, 400, { error: 'letter' });
    try {
      const [clicks, info] = await Promise.all([kitGet(q, '/broadcasts/' + letter + '/clicks?per_page=100', true), kitGet(q, '/broadcasts/' + letter, false)]);
      const links = ((clicks.broadcast && clicks.broadcast.clicks) || [])
        .map(c => ({ url: noQuery(c.url), clicks: c.unique_clicks || 0 }))
        .filter(c => c.clicks > 0).sort((x, y) => y.clicks - x.clicks).slice(0, 5);
      const subject = info.broadcast && info.broadcast.subject;
      const tag = subject ? a.cleanTag(subject) : null, sent = info.broadcast && info.broadcast.send_at;
      let visits = null;
      if (tag && sent) { // visits from before it was sent are test copies
        const v = await q(`SELECT count(*)::int AS n FROM analytics_sessions
          WHERE env = $1 AND bot_signal IS NULL AND utm_source IN ('kit', 'convertkit') AND utm_campaign = $2 AND created_at >= $3::timestamptz`, [env, tag, sent]);
        visits = (v[0] && v[0].n) || 0;
      }
      return a.send(res, 200, { links, visits });
    } catch (e) {
      console.error('analytics newsletter letter failed:', e.message);
      return a.send(res, 502, { error: 'kit' });
    }
  }

  let period = url.searchParams.get('period') || '7';
  period = h.OLD_NAMES[period] || period;
  const from = url.searchParams.get('from'), to = url.searchParams.get('to');
  if (!h.PERIODS.includes(period) || (period === 'custom' && !(h.validDay(from) && h.validDay(to)))) period = '7';
  const today = h.albertaDate();
  let firstDay = null;
  try {
    const c = await q(`SELECT (min(created_at) AT TIME ZONE '${h.TZ}')::date::text AS d FROM analytics_events WHERE env = $1`, [env]);
    firstDay = c[0] && c[0].d;
  } catch (e) {}
  const w = h.periodWindow(period, from, to, today, h.albertaClock(), firstDay);

  // Subscribers and letters load separately: if one fails, the other still shows.
  const subsP = (async () => {
    const plan = bucketsFor(w.start, w.end);
    const chartFrom = plan.from < w.start ? plan.from : w.start;
    const [inPeriod, now, joined, chartJoined, left] = await Promise.all([growth(q, w.start, w.end, today), growth(q, today, today, today),
      joiners(q, w.start, w.end, today), joiners(q, chartFrom, w.end, today), testLeavers(q)]);
    const real = (g, from, to) => ({ new: Math.max(0, g.new - inWindow(chartJoined.tests, from, to)), gone: Math.max(0, g.gone - inWindow(left, from, to)), total: g.total });
    const period = real(inPeriod, w.start, w.end);
    const rows = await inBatches(plan.buckets, 6, b => growth(q, b.from, b.to, today).then(g => Object.assign({ from: b.from, to: b.to, partial: b.to === today || undefined }, real(g, b.from, b.to))));
    return { total: now.total, newInPeriod: period.new, unsubscribed: period.gone, sources: joined.sources,
      testsLeftOut: inPeriod.new - period.new + inPeriod.gone - period.gone,
      unit: plan.unit, label: plan.label, buckets: rows };
  })().catch(e => { console.error('analytics newsletter subscribers failed:', e.message); return null; });

  const lettersP = (async () => {
    const body = await kitGet(q, '/broadcasts/stats?status=completed&per_page=' + LETTERS, true);
    const list = (body.broadcasts || []).filter(b => b.stats && b.stats.recipients > 0).map(b => ({
      id: b.id, subject: b.subject || '(no subject)', sentAt: b.send_at, recipients: b.stats.recipients,
      openRate: round1(b.stats.open_rate || 0), clickRate: round1(b.stats.click_rate || 0), left: b.stats.unsubscribes == null ? null : b.stats.unsubscribes, unsubRate: round1(b.stats.unsubscribe_rate || 0)
    })).sort((x, y) => (x.sentAt < y.sentAt ? 1 : -1));
    const avg = k => list.length ? round1(list.reduce((t, l) => t + l[k], 0) / list.length) : null;
    return { letters: list, usual: { openRate: avg('openRate'), clickRate: avg('clickRate'), unsubRate: avg('unsubRate'), of: list.length } };
  })().catch(e => { console.error('analytics newsletter letters failed:', e.message); return null; });

  const [subscribers, l] = await Promise.all([subsP, lettersP]);
  return a.send(res, 200, { connected: true, period, start: w.start, lastDay: w.end, today,
    subscribers, letters: l ? l.letters : null, usual: l ? l.usual : null });
};
module.exports.kitGet = kitGet;
