// GET /api/analytics/report?period=7&traffic=people&env=production — owner only (signed-in cookie).
//   200 { ...aggregates }   401 not signed in
// Periods are whole days in Alberta Time (America/Edmonton) that end at the end of yesterday, so a
// half-finished today never drags a comparison down. Today is reported separately as "today so far".
// The previous period is the same number of days just before. "Visitors" are tab sessions, an estimate.
// Traffic: people = likely human + unknown (default), all, bots.
const a = require('../_analytics');
const o = require('../_owner');

const TZ = 'America/Edmonton';
const VAULT_PATHS = ['/resources', '/ux-portfolios', '/claude-skills', '/case-study-to-presentation'];
const CASE_STUDIES = ['/barstool', '/proposify', '/veerum', '/max-retail'];
const PERIODS = [1, 7, 30, 365];

function albertaDate() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
function addDays(ymd, n) {
  const d = new Date(ymd + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// Sessions labelled bot / human / unknown (explainable rules), filtered by the traffic choice; their events
// with the Alberta day and hour. $1 env, $2 traffic, $3 first day to fetch.
const BASE = `
WITH cls AS (
  SELECT s.*,
    CASE WHEN s.bot_signal IS NOT NULL THEN 'bot'
         WHEN s.interacted AND EXISTS (SELECT 1 FROM analytics_events e WHERE e.session_id = s.id
              AND (e.kind = 'click' OR e.active_ms >= 2000)) THEN 'human'
         ELSE 'unknown' END AS cls,
    (s.created_at AT TIME ZONE '${TZ}')::date AS day
  FROM analytics_sessions s
  WHERE s.env = $1 AND s.last_seen_at >= (($3::date)::timestamp AT TIME ZONE '${TZ}')
),
ss AS (SELECT * FROM cls WHERE CASE $2 WHEN 'all' THEN true WHEN 'bots' THEN cls = 'bot' ELSE cls <> 'bot' END),
ev AS (
  SELECT e.*, (e.created_at AT TIME ZONE '${TZ}')::date AS day,
    extract(hour FROM e.created_at AT TIME ZONE '${TZ}')::int AS hour
  FROM analytics_events e JOIN ss ON ss.id = e.session_id
  WHERE e.created_at >= (($3::date)::timestamp AT TIME ZONE '${TZ}')
)`;

const RESOURCE_KEY = `CASE WHEN label = 'portfolio' THEN 'portfolio:' || coalesce(target, 'unknown') ELSE label END`;
const IS_RESOURCE = `(label LIKE 'vault-card:%' OR label LIKE 'skill-card:%' OR label = 'portfolio')`;

// One window of the four counted numbers. $4 start (inclusive), $5 end (exclusive), $6 vault paths.
const TOTALS = `${BASE}
  SELECT count(DISTINCT session_id)::int AS visitors,
    (count(*) FILTER (WHERE kind = 'page'))::int AS views,
    (count(DISTINCT session_id) FILTER (WHERE kind = 'page' AND path = ANY($6)))::int AS vault_visitors,
    (count(*) FILTER (WHERE kind = 'click' AND ${IS_RESOURCE}))::int AS resource_clicks
  FROM ev WHERE day >= $4::date AND day < $5::date`;

function pickSeries(r) {
  r = r || {};
  return { visitors: r.visitors || 0, views: r.views || 0, vaultVisitors: r.vault_visitors || 0, resourceClicks: r.resource_clicks || 0 };
}

module.exports = async (req, res) => {
  if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return a.send(res, 405); }
  const q = a.getRunner();
  if (!q) return a.send(res, 503, { error: 'no database' });
  try { await a.ensureSchema(q); } catch (e) { console.error('analytics schema failed:', e.message); return a.send(res, 503, { error: 'database' }); }
  if (!(await o.isOwner(q, req))) return a.send(res, 401, { error: 'sign in' });
  res.setHeader('Set-Cookie', o.skipCookie(req)); // keep skipping her own visits on the site

  const url = new URL(req.url, 'http://x');
  const period = PERIODS.includes(Number(url.searchParams.get('period'))) ? Number(url.searchParams.get('period')) : 7;
  const traffic = ['people', 'all', 'bots'].includes(url.searchParams.get('traffic')) ? url.searchParams.get('traffic') : 'people';
  const defaultEnv = process.env.VERCEL_ENV === 'production' ? 'production' : (process.env.VERCEL_ENV || 'development');
  const env = ['production', 'preview', 'development'].includes(url.searchParams.get('env')) ? url.searchParams.get('env') : defaultEnv;

  // Backstage health and the skipped-browser list. Each fails on its own, never the whole report.
  let skipped = [], check = null, lastVisit = null;
  try { check = await a.readCheck(q, env); } catch (e) { console.error('analytics check read failed:', e.message); }
  try {
    const lv = await q(`SELECT max(last_seen_at) AS at FROM analytics_sessions WHERE env = $1 AND bot_signal IS NULL`, [env]);
    lastVisit = lv[0] && lv[0].at ? new Date(lv[0].at).toISOString() : null;
  } catch (e) { console.error('analytics health read failed:', e.message); }
  try { skipped = await o.skippedBrowsers(q, req); } catch (e) { console.error('analytics skipped list failed:', e.message); }

  const today = albertaDate();
  const start = addDays(today, -period);          // current period: [start, today)
  const prevStart = addDays(today, -2 * period);  // previous period: [prevStart, start)
  const tomorrow = addDays(today, 1);
  const p = [env, traffic, prevStart];
  const inPeriod = [...p, start, today];

  try {
    const [cur, prev, now, series, resources, sources, pages, clicks, hiring, countries, devices, coverage] = await Promise.all([
      q(TOTALS, [...p, start, today, VAULT_PATHS]),
      q(TOTALS, [...p, prevStart, start, VAULT_PATHS]),
      q(TOTALS, [...p, today, tomorrow, VAULT_PATHS]),
      // One bar per day, or per hour when the period is yesterday.
      q(`${BASE}
         SELECT ${period === 1 ? 'hour AS bucket' : 'day::text AS bucket'},
           count(DISTINCT session_id)::int AS visitors,
           (count(*) FILTER (WHERE kind = 'page'))::int AS views,
           (count(DISTINCT session_id) FILTER (WHERE kind = 'page' AND path = ANY($6)))::int AS vault_visitors,
           (count(*) FILTER (WHERE kind = 'click' AND ${IS_RESOURCE}))::int AS resource_clicks
         FROM ev WHERE day >= $4::date AND day < $5::date GROUP BY 1 ORDER BY 1`, [...inPeriod, VAULT_PATHS]),
      q(`${BASE}
         SELECT ${RESOURCE_KEY} AS key, count(*)::int AS n FROM ev
         WHERE kind = 'click' AND ${IS_RESOURCE} AND day >= $4::date AND day < $5::date
         GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 50`, inPeriod),
      q(`${BASE}
         SELECT utm_source, utm_campaign, referrer_host, count(*)::int AS n FROM ss
         WHERE day >= $4::date AND day < $5::date GROUP BY 1, 2, 3 ORDER BY 4 DESC LIMIT 500`, inPeriod),
      q(`${BASE}
         SELECT path, count(*)::int AS n, round(avg(active_ms))::int AS avg_ms,
           round(avg(scroll_pct))::int AS avg_scroll, round(100.0 * avg((scroll_pct >= 90)::int))::int AS pct_end
         FROM ev WHERE kind = 'page' AND day >= $4::date AND day < $5::date
         GROUP BY path ORDER BY n DESC, path LIMIT 50`, inPeriod),
      q(`${BASE}
         SELECT label, target, count(*)::int AS n FROM ev
         WHERE kind = 'click' AND day >= $4::date AND day < $5::date
         GROUP BY 1, 2 ORDER BY 3 DESC, 1 LIMIT 50`, inPeriod),
      // Likely hiring: 2+ case studies, or the resume, in one visit. Fetched across both periods and today.
      q(`${BASE}
         SELECT ss.day::text AS day, to_char(ss.created_at AT TIME ZONE '${TZ}', 'Mon FMDD, FMHH12:MI am') AS at,
           ss.utm_source, ss.utm_campaign, ss.referrer_host, ss.country, ss.city,
           array_remove(array_agg(DISTINCT ev.path) FILTER (WHERE ev.kind = 'page' AND ev.path = ANY($4)), NULL) AS case_studies,
           bool_or(ev.kind = 'click' AND ev.target LIKE '%resume%.pdf') AS resume
         FROM ss JOIN ev ON ev.session_id = ss.id
         GROUP BY ss.id, ss.day, ss.created_at, ss.utm_source, ss.utm_campaign, ss.referrer_host, ss.country, ss.city
         HAVING count(DISTINCT ev.path) FILTER (WHERE ev.kind = 'page' AND ev.path = ANY($4)) >= 2
             OR bool_or(ev.kind = 'click' AND ev.target LIKE '%resume%.pdf')
         ORDER BY ss.created_at DESC LIMIT 500`, [...p, CASE_STUDIES]),
      q(`${BASE}
         SELECT coalesce(country, 'unknown') AS name, count(*)::int AS n FROM ss
         WHERE day >= $4::date AND day < $5::date GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 50`, inPeriod),
      q(`${BASE}
         SELECT coalesce(device, 'unknown') AS name, count(*)::int AS n FROM ss
         WHERE day >= $4::date AND day < $5::date GROUP BY 1 ORDER BY 2 DESC`, inPeriod),
      q(`SELECT (min(created_at) AT TIME ZONE '${TZ}')::date::text AS first_day FROM analytics_events WHERE env = $1`, [env])
    ]);

    // Zero-filled chart buckets.
    const buckets = [];
    const byKey = Object.fromEntries(series.map(r => [String(r.bucket), r]));
    if (period === 1) for (let h = 0; h < 24; h++) buckets.push({ key: String(h), ...pickSeries(byKey[String(h)]) });
    else for (let d = start; d < today; d = addDays(d, 1)) buckets.push({ key: d, ...pickSeries(byKey[d]) });

    const count = (from, to) => hiring.filter(h => h.day >= from && h.day < to).length;
    const totals = (r, hires) => ({ visitors: r.visitors, views: r.views, vaultVisitors: r.vault_visitors,
      resourceClicks: r.resource_clicks, hiring: hires });
    const firstDay = coverage[0] && coverage[0].first_day;

    // Sources: channels (LinkedIn, search…) with their parts, and the finer list (each /go link or site).
    const chan = new Map(), detail = new Map();
    for (const r of sources) {
      const c = a.channelOf(r.utm_source, r.referrer_host);
      const dname = c + ' \u00b7 ' + a.sourceDetail(r.utm_source, r.utm_campaign, r.referrer_host);
      const ch = chan.get(c) || { name: c, n: 0, parts: new Map() };
      ch.n += r.n; ch.parts.set(dname, (ch.parts.get(dname) || 0) + r.n); chan.set(c, ch);
      detail.set(dname, (detail.get(dname) || 0) + r.n);
    }
    const byN = (x, y) => y.n - x.n || (x.name < y.name ? -1 : 1);
    const channels = [...chan.values()].map(ch => ({ name: ch.name, n: ch.n, parts: ch.parts.size })).sort(byN);
    const sourceDetails = [...detail].map(([name, n]) => ({ name, n })).sort(byN).slice(0, 50);
    const fromLabel = h => {
      const c = a.channelOf(h.utm_source, h.referrer_host), d = a.sourceDetail(h.utm_source, h.utm_campaign, h.referrer_host);
      return c === 'direct or unknown' ? c : c + ' (' + d + ')';
    };

    return a.send(res, 200, {
      env, traffic, period, today, start, prevStart, timezone: 'Alberta Time', firstDay,
      // The earlier period only counts as real when tracking had started by its first day.
      previousComplete: Boolean(firstDay && firstDay <= prevStart),
      current: totals(cur[0], count(start, today)),
      previous: totals(prev[0], count(prevStart, start)),
      todaySoFar: totals(now[0], count(today, tomorrow)),
      chart: { unit: period === 1 ? 'hour' : 'day', buckets },
      resources, channels, sourceDetails, pages, clicks, countries, devices, skipped, check, lastVisit,
      hiring: hiring.filter(h => h.day >= start && h.day < today).slice(0, 50).map(h => ({ at: h.at, source: fromLabel(h),
        country: h.country, city: h.city, caseStudies: h.case_studies || [], resume: h.resume === true }))
    });
  } catch (e) {
    console.error('analytics report failed:', e.message);
    return a.send(res, 500, { error: 'report' });
  }
};
