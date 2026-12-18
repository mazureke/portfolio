// GET /api/analytics/report?days=30&traffic=people&env=production — owner only (signed-in cookie).
//   200 { ...aggregates }   401 not signed in
// Days and times are in Alberta Time (America/Edmonton). "Visitors" are tab sessions, an estimate.
// Traffic: people = likely human + unknown (default), all, bots.
const a = require('../_analytics');
const o = require('../_owner');

const TZ = 'America/Edmonton';
const VAULT_PATHS = ['/resources', '/ux-portfolios', '/claude-skills', '/case-study-to-presentation'];
const CASE_STUDIES = ['/barstool', '/proposify', '/veerum', '/max-retail'];
const DAY_OPTIONS = [7, 30, 90, 365];

function albertaDate(offsetDays) {
  const d = new Date(Date.now() + offsetDays * 86400000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}
function addDays(ymd, n) {
  const d = new Date(ymd + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// Shared start of every query: sessions in range, each labelled bot / human / unknown with its reason
// kept explainable, filtered by the traffic choice; then their events, each with its Alberta day.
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
  SELECT e.*, (e.created_at AT TIME ZONE '${TZ}')::date AS day
  FROM analytics_events e JOIN ss ON ss.id = e.session_id
  WHERE e.created_at >= (($3::date)::timestamp AT TIME ZONE '${TZ}')
)`;

const RESOURCE_KEY = `CASE WHEN label = 'portfolio' THEN 'portfolio:' || coalesce(target, 'unknown') ELSE label END`;
const IS_RESOURCE = `(label LIKE 'vault-card:%' OR label LIKE 'skill-card:%' OR label = 'portfolio')`;

module.exports = async (req, res) => {
  if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return a.send(res, 405); }
  const q = a.getRunner();
  if (!q) return a.send(res, 503, { error: 'no database' });
  try { await a.ensureSchema(q); } catch (e) { console.error('analytics schema failed:', e.message); return a.send(res, 503, { error: 'database' }); }
  if (!(await o.isOwner(q, req))) return a.send(res, 401, { error: 'sign in' });

  const url = new URL(req.url, 'http://x');
  const days = DAY_OPTIONS.includes(Number(url.searchParams.get('days'))) ? Number(url.searchParams.get('days')) : 30;
  const traffic = ['people', 'all', 'bots'].includes(url.searchParams.get('traffic')) ? url.searchParams.get('traffic') : 'people';
  const defaultEnv = process.env.VERCEL_ENV === 'production' ? 'production' : (process.env.VERCEL_ENV || 'development');
  const env = ['production', 'preview', 'development'].includes(url.searchParams.get('env')) ? url.searchParams.get('env') : defaultEnv;

  const today = albertaDate(0);
  const yesterday = addDays(today, -1);
  const periodStart = addDays(today, -(days - 1));
  const fetchStart = days >= 8 ? periodStart : addDays(today, -8); // Today needs the 7 days before yesterday
  const p = [env, traffic, fetchStart];

  try {
    const [daily, resources, sources, pages, clicks, hiring, countries, devices, coverage] = await Promise.all([
      q(`${BASE}
         SELECT day::text,
           count(DISTINCT session_id)::int AS visitors,
           (count(*) FILTER (WHERE kind = 'page'))::int AS views,
           (count(*) FILTER (WHERE kind = 'click'))::int AS clicks,
           coalesce(sum(active_ms) FILTER (WHERE kind = 'page'), 0)::bigint AS active_ms,
           (count(DISTINCT session_id) FILTER (WHERE kind = 'page' AND path = ANY($4)))::int AS vault_visitors,
           (count(*) FILTER (WHERE kind = 'click' AND ${IS_RESOURCE}))::int AS resource_clicks
         FROM ev GROUP BY day ORDER BY day`, [...p, VAULT_PATHS]),
      q(`${BASE}
         SELECT ${RESOURCE_KEY} AS key,
           (count(*) FILTER (WHERE day >= $4::date))::int AS period,
           (count(*) FILTER (WHERE day = $5::date))::int AS yesterday,
           (count(*) FILTER (WHERE day >= $6::date AND day < $7::date))::int AS week
         FROM ev WHERE kind = 'click' AND ${IS_RESOURCE}
         GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 50`, [...p, periodStart, yesterday, addDays(today, -7), today]),
      q(`${BASE}
         SELECT coalesce(utm_source, referrer_host, 'direct') AS source,
           (count(*) FILTER (WHERE day >= $4::date))::int AS period,
           (count(*) FILTER (WHERE day = $5::date))::int AS yesterday
         FROM ss GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 15`, [...p, periodStart, yesterday]),
      q(`${BASE}
         SELECT path, count(*)::int AS views, round(avg(active_ms))::int AS avg_ms,
           round(avg(scroll_pct))::int AS avg_scroll, round(100.0 * avg((scroll_pct >= 90)::int))::int AS pct_end
         FROM ev WHERE kind = 'page' AND day >= $4::date
         GROUP BY path ORDER BY views DESC, path LIMIT 30`, [...p, periodStart]),
      q(`${BASE}
         SELECT label, target, count(*)::int AS clicks
         FROM ev WHERE kind = 'click' AND day >= $4::date
         GROUP BY 1, 2 ORDER BY 3 DESC, 1 LIMIT 40`, [...p, periodStart]),
      q(`${BASE}
         SELECT ss.id, ss.day::text, to_char(ss.created_at AT TIME ZONE '${TZ}', 'Mon DD, HH12:MI am') AS at,
           coalesce(ss.utm_source, ss.referrer_host, 'direct') AS source, ss.country, ss.city,
           array_remove(array_agg(DISTINCT ev.path) FILTER (WHERE ev.kind = 'page' AND ev.path = ANY($5)), NULL) AS case_studies,
           bool_or(ev.kind = 'click' AND ev.target LIKE '%resume%.pdf') AS resume
         FROM ss JOIN ev ON ev.session_id = ss.id
         WHERE ss.day >= $4::date
         GROUP BY ss.id, ss.day, ss.created_at, source, ss.country, ss.city
         HAVING count(DISTINCT ev.path) FILTER (WHERE ev.kind = 'page' AND ev.path = ANY($5)) >= 2
             OR bool_or(ev.kind = 'click' AND ev.target LIKE '%resume%.pdf')
         ORDER BY ss.created_at DESC LIMIT 200`, [...p, periodStart, CASE_STUDIES]),
      q(`${BASE}
         SELECT coalesce(country, 'unknown') AS country, count(*)::int AS visitors
         FROM ss WHERE day >= $4::date GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 10`, [...p, periodStart]),
      q(`${BASE}
         SELECT coalesce(device, 'unknown') AS device, count(*)::int AS visitors
         FROM ss WHERE day >= $4::date GROUP BY 1 ORDER BY 2 DESC`, [...p, periodStart]),
      q(`SELECT (min(created_at) AT TIME ZONE '${TZ}')::date::text AS first_day FROM analytics_events WHERE env = $1`, [env])
    ]);

    // Zero-fill the days so charts and averages count quiet days.
    const byDay = Object.fromEntries(daily.map(r => [r.day, r]));
    const series = [];
    for (let d = fetchStart; d <= today; d = addDays(d, 1)) {
      const r = byDay[d] || {};
      series.push({ day: d, visitors: r.visitors || 0, views: r.views || 0, clicks: r.clicks || 0,
        activeMs: Number(r.active_ms || 0), vaultVisitors: r.vault_visitors || 0, resourceClicks: r.resource_clicks || 0 });
    }
    const pick = d => series.find(s => s.day === d) || { visitors: 0, views: 0, clicks: 0, activeMs: 0, vaultVisitors: 0, resourceClicks: 0 };
    const prior = series.filter(s => s.day >= addDays(today, -8) && s.day < yesterday);
    const avg = k => prior.length ? prior.reduce((n, s) => n + s[k], 0) / prior.length : 0;
    const keys = ['visitors', 'views', 'clicks', 'vaultVisitors', 'resourceClicks'];

    return a.send(res, 200, {
      env, traffic, days, today, yesterday, periodStart, timezone: 'Alberta Time',
      firstDay: coverage[0] && coverage[0].first_day,
      yesterdayVsWeek: Object.fromEntries(keys.map(k => [k, { yesterday: pick(yesterday)[k], weekAvg: Math.round(avg(k) * 10) / 10 }])),
      series: series.filter(s => s.day >= periodStart),
      resources, sources, pages, clicks,
      hiring: {
        period: hiring.length,
        yesterday: hiring.filter(h => h.day === yesterday).length,
        recent: hiring.slice(0, 10).map(h => ({ at: h.at, source: h.source, country: h.country, city: h.city,
          caseStudies: h.case_studies || [], resume: h.resume === true }))
      },
      countries, devices
    });
  } catch (e) {
    console.error('analytics report failed:', e.message);
    return a.send(res, 500, { error: 'report' });
  }
};
