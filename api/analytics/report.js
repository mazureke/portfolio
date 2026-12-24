// GET /api/analytics/report?period=7&traffic=people&env=production — owner only (signed-in cookie).
//     period=custom&from=YYYY-MM-DD&to=YYYY-MM-DD for a custom range (up to a year back, ending today at the latest).
//   200 { ...aggregates }   401 not signed in
// Periods are days in Alberta Time (America/Edmonton). One that ends today runs up to now, and is compared with
// the period before it cut at the same time of day. "Visitors" are tab sessions, an estimate.
// Traffic: people = likely human + unknown (default), all, bots.
const a = require('../_analytics');
const o = require('../_owner');

const TZ = 'America/Edmonton';
const VAULT_PATHS = ['/resources', '/ux-portfolios', '/claude-skills', '/case-study-to-presentation'];
const CASE_STUDIES = ['/barstool', '/proposify', '/veerum', '/max-retail'];
// The period menu (her picks, Dec 21, 2026: today included, as in Mixpanel, Amplitude, Shopify and Plausible;
// Plausible's preset list; a custom range). "0" and "1" are the old names for today and yesterday.
const PERIODS = ['today', 'yesterday', '7', '30', 'mtd', 'lastmonth', 'ytd', '365', 'all', 'custom'];
const OLD_NAMES = { '0': 'today', '1': 'yesterday' };
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const pad2 = n => String(n).padStart(2, '0');
const firstOf = ymd => ymd.slice(0, 8) + '01';
const daysInMonth = ymd => new Date(Date.UTC(+ymd.slice(0, 4), +ymd.slice(5, 7), 0)).getUTCDate();
const daysBetween = (a, b) => Math.round((new Date(b + 'T12:00:00Z') - new Date(a + 'T12:00:00Z')) / 864e5);
const validDay = s => YMD.test(s || '') && new Date(s + 'T12:00:00Z').toISOString().slice(0, 10) === s;

// The period's days (start and end included) and the earlier period it's compared with, as Alberta local times
// ("YYYY-MM-DD" means midnight; the end is not included).
function periodWindow(key, from, to, today, clock, firstDay) {
  const oldest = addDays(today, -364); // visits are kept a year
  let start, end;
  if (key === 'today') start = end = today;
  else if (key === 'yesterday') start = end = addDays(today, -1);
  else if (key === '7') { start = addDays(today, -6); end = today; }
  else if (key === '30') { start = addDays(today, -29); end = today; }
  else if (key === '365') { start = oldest; end = today; }
  else if (key === 'mtd') { start = firstOf(today); end = today; }
  else if (key === 'lastmonth') { end = addDays(firstOf(today), -1); start = firstOf(end); }
  else if (key === 'ytd') { start = today.slice(0, 4) + '-01-01'; end = today; }
  else if (key === 'all') { start = firstDay && firstDay > oldest ? firstDay : oldest; if (start > today) start = today; end = today; }
  else { // custom: swapped if backwards, kept within the last year
    start = from < to ? from : to; end = from < to ? to : from;
    if (end > today) end = today; if (start < oldest) start = oldest; if (start > end) start = end;
  }
  const live = end === today, days = daysBetween(start, end) + 1;
  const cut = d => live ? d + ' ' + clock : addDays(d, 1); // the earlier period stops at the same point
  let prevStart, prevEnd, prevTo;
  if (key === 'all') { prevStart = prevEnd = start; prevTo = start; } // nothing before "all time"
  else if (key === 'lastmonth') { prevEnd = addDays(start, -1); prevStart = firstOf(prevEnd); prevTo = start; }
  else if (key === 'mtd' || key === 'ytd') {
    // the same stretch of last month (or last year), up to the same date and time; a missing date (the 31st,
    // Feb 29) stops at the end of the shorter month
    prevStart = key === 'mtd' ? firstOf(addDays(start, -1)) : (+today.slice(0, 4) - 1) + '-01-01';
    const month = key === 'mtd' ? prevStart : prevStart.slice(0, 5) + today.slice(5, 7) + '-01';
    const dom = Math.min(+today.slice(8, 10), daysInMonth(month));
    prevEnd = month.slice(0, 8) + pad2(dom);
    prevTo = dom < +today.slice(8, 10) ? addDays(prevEnd, 1) : cut(prevEnd);
  } else { prevStart = addDays(start, -days); prevEnd = addDays(end, -days); prevTo = live ? cut(prevEnd) : start; }
  return { start, end, live, days, curFrom: start, curTo: cut(end), prevStart, prevEnd, prevFrom: prevStart, prevTo, hasPrev: key !== 'all' };
}


function albertaDate() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
// Alberta wall-clock time now, "HH:MM:SS".
function albertaClock() {
  return new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(new Date());
}
function addDays(ymd, n) {
  const d = new Date(ymd + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// A tab opened from another of her pages, or from one of her addresses to another (dandydesign.ca to subscribe.): its page
// views and clicks count, but it's part of a visit already counted, so it's never a visit of its own (Dec 24, 2026).
const OWN = `(s.utm_source IS NULL AND (coalesce(s.via, '') = 'own-site' OR coalesce(s.referrer_host, '') IN ('dandydesign.ca', 'subscribe.dandydesign.ca')))`;

// Sessions labelled bot / human / unknown (explainable rules), filtered by the traffic choice; their events
// with the Alberta day and hour. $1 env, $2 traffic, $3 first day to fetch.
const BASE = `
WITH cls AS (
  SELECT s.*,
    CASE WHEN s.bot_signal IS NOT NULL OR (s.datacenter AND NOT s.interacted) THEN 'bot' -- a rented server that never scrolled or clicked
         WHEN s.interacted AND EXISTS (SELECT 1 FROM analytics_events e WHERE e.session_id = s.id
              AND (e.kind = 'click' OR e.active_ms >= 2000)) THEN 'human'
         ELSE 'unknown' END AS cls,
    ${OWN} AS own,
    (s.created_at AT TIME ZONE '${TZ}')::date AS day, (s.created_at AT TIME ZONE '${TZ}') AS lts
  FROM analytics_sessions s
  WHERE s.env = $1 AND s.last_seen_at >= (($3::date)::timestamp AT TIME ZONE '${TZ}') /*TESTS*/
),
ss AS (SELECT * FROM cls WHERE CASE $2 WHEN 'all' THEN true WHEN 'bots' THEN cls = 'bot' ELSE cls <> 'bot' END),
ev AS (
  SELECT e.*, ss.own, (e.created_at AT TIME ZONE '${TZ}')::date AS day, (e.created_at AT TIME ZONE '${TZ}') AS lts,
    extract(hour FROM e.created_at AT TIME ZONE '${TZ}')::int AS hour
  FROM analytics_events e JOIN ss ON ss.id = e.session_id
  WHERE e.created_at >= (($3::date)::timestamp AT TIME ZONE '${TZ}')
)`;

const PER_PAGE = 100; // visits listed for each landing page

// What a.sourceOf needs to say where a visit came from.
const SOURCE = `utm_source, utm_campaign, referrer_host, via, from_source, from_campaign, from_ref, from_via, coalesce(been_here, false) AS been_here`;

// What each visit did after its first page (Emilie, Dec 24, 2026). step: went on to another page (next lists them in the
// order first seen), clicked a link without opening another page here, stayed (scrolled, tapped or typed), or none (no scroll
// or click: can be a bot posing as a browser, or someone who left at once). A few visits have no landing page recorded,
// because a click arrived before the page did: their first page event is the landing page.
const LANDED = `,
landed AS (
  SELECT s.*, coalesce(s.landing_path, e.first) AS start, o.next, e.ms, e.clicks,
    CASE WHEN o.next IS NOT NULL THEN 'page' WHEN e.clicks > 0 THEN 'link' WHEN s.interacted THEN 'stayed' ELSE 'none' END AS step
  FROM ss s
  CROSS JOIN LATERAL (SELECT (array_agg(path ORDER BY created_at, id) FILTER (WHERE kind = 'page'))[1] AS first,
    coalesce(sum(active_ms), 0)::int AS ms, (count(*) FILTER (WHERE kind = 'click'))::int AS clicks
    FROM analytics_events WHERE session_id = s.id) e
  CROSS JOIN LATERAL (SELECT array_agg(path ORDER BY at, path) AS next FROM (SELECT path, min(created_at) AS at FROM analytics_events
    WHERE session_id = s.id AND kind = 'page' AND path <> coalesce(s.landing_path, e.first) GROUP BY path) x) o
  WHERE NOT s.own AND s.lts >= $4::timestamp AND s.lts < $5::timestamp
)`;

const RESOURCE_KEY = `CASE WHEN label = 'portfolio' THEN 'portfolio:' || coalesce(target, 'unknown') ELSE label END`;
const IS_RESOURCE = `(label LIKE 'vault-card:%' OR label LIKE 'skill-card:%' OR label = 'portfolio')`;

// One window of the four counted numbers. $4 start, $5 end (Alberta local times, end not included), $6 vault paths.
const TOTALS = `${BASE}
  SELECT (count(DISTINCT session_id) FILTER (WHERE NOT own))::int AS visitors,
    (count(*) FILTER (WHERE kind = 'page'))::int AS views,
    (count(DISTINCT session_id) FILTER (WHERE kind = 'page' AND path = ANY($6)))::int AS vault_visitors,
    (count(*) FILTER (WHERE kind = 'click' AND ${IS_RESOURCE}))::int AS resource_clicks
  FROM ev WHERE lts >= $4::timestamp AND lts < $5::timestamp`;

// People coming back: browsers that were here on an earlier day, each counted once. Only the first visit of a day carries
// the note, so a returning browser's first day in the window is either one whose last visit was before the window, or its
// second day ever (its first was inside the window). $4 start, $5 end; $6 the window's first day.
const BACK = `${BASE}
  SELECT count(*)::int AS n FROM ss
  WHERE NOT own AND visit_days >= 2 AND (prev_visit_day < $6::date OR visit_days = 2) AND lts >= $4::timestamp AND lts < $5::timestamp`;

function pickSeries(r) {
  r = r || {};
  return { visitors: r.visitors || 0, views: r.views || 0, vaultVisitors: r.vault_visitors || 0, resourceClicks: r.resource_clicks || 0 };
}

// The Vault funnel (Dec 20, 2026). Each step counts visitors who also reached every step before it.
// $4 start (inclusive), $5 end (exclusive).
const FUNNEL = `${BASE},
f AS (
  SELECT session_id,
    bool_or(label = 'locked-view') AS a, bool_or(label = 'ask-seen') AS b, bool_or(label = 'field-start') AS c,
    bool_or(label = 'submit') AS d,
    bool_or(label = 'result' AND target = 'new') AS rn, bool_or(label = 'result' AND target = 'existing') AS re,
    bool_or(label = 'ask-seen' AND target = 'banner') AS sb, bool_or(label = 'ask-seen' AND target = 'popup') AS sp,
    bool_or(label = 'field-start' AND target = 'banner') AS cb, bool_or(label = 'field-start' AND target = 'popup') AS cp,
    bool_or(label = 'submit' AND target = 'banner') AS db, bool_or(label = 'submit' AND target = 'popup') AS dp,
    bool_or(label = 'ask-seen' AND target = 'newsletters') AS sn, bool_or(label = 'field-start' AND target = 'newsletters') AS cn,
    bool_or(label = 'submit' AND target = 'newsletters') AS dn
  FROM ev WHERE kind = 'vault' AND lts >= $4::timestamp AND lts < $5::timestamp GROUP BY session_id
)
SELECT
  (count(*) FILTER (WHERE a))::int AS reached,
  (count(*) FILTER (WHERE a AND b))::int AS saw,
  (count(*) FILTER (WHERE a AND b AND c))::int AS started,
  (count(*) FILTER (WHERE a AND b AND c AND d))::int AS submitted,
  (count(*) FILTER (WHERE a AND b AND c AND d AND rn))::int AS got_new,
  (count(*) FILTER (WHERE a AND b AND c AND d AND re AND NOT rn))::int AS got_existing,
  (count(*) FILTER (WHERE a AND sb))::int AS saw_banner, (count(*) FILTER (WHERE a AND sp))::int AS saw_popup,
  (count(*) FILTER (WHERE a AND cb))::int AS started_banner, (count(*) FILTER (WHERE a AND cp))::int AS started_popup,
  (count(*) FILTER (WHERE a AND db))::int AS submitted_banner, (count(*) FILTER (WHERE a AND dp))::int AS submitted_popup,
  -- Newsletters (letter pages' popup and the signup card, Dec 22, 2026): they never pass the locked Vault, so no "a" here
  (count(*) FILTER (WHERE sn))::int AS saw_newsletters, (count(*) FILTER (WHERE sn AND cn))::int AS started_newsletters,
  (count(*) FILTER (WHERE sn AND cn AND dn))::int AS submitted_newsletters
FROM f`;
// The funnel's daily trend: per day a visit first reached the locked Vault, how many reached it and how many got in.
const FUNNEL_DAILY = `${BASE},
f AS (
  SELECT session_id, min(day) FILTER (WHERE label = 'locked-view') AS first_day,
    bool_or(label = 'ask-seen') AS b, bool_or(label = 'field-start') AS c, bool_or(label = 'submit') AS d,
    bool_or(label = 'result' AND target IN ('new', 'existing')) AS r
  FROM ev WHERE kind = 'vault' AND lts >= $4::timestamp AND lts < $5::timestamp GROUP BY session_id
)
SELECT first_day::text AS bucket, count(*)::int AS reached, (count(*) FILTER (WHERE b AND c AND d AND r))::int AS got
FROM f WHERE first_day IS NOT NULL GROUP BY 1`;
// Why people stopped: how many times each happened (not visitors).
const STOPS = `${BASE}
  SELECT CASE WHEN label = 'popup-close' THEN 'popup-close' ELSE target END AS reason, count(*)::int AS n FROM ev
  WHERE kind = 'vault' AND label IN ('stop', 'popup-close') AND lts >= $4::timestamp AND lts < $5::timestamp
  GROUP BY 1 ORDER BY 2 DESC`;
// Visits that arrived through the newsletter confirm link (Kit's confirm redirect is go/newsletter-confirmed).
const CONFIRM_LINK = `${BASE}
  SELECT count(*)::int AS n FROM ss WHERE utm_campaign = 'newsletter-confirmed' AND lts >= $4::timestamp AND lts < $5::timestamp`;

// New confirmed subscribers from Kit for a window: people who joined in it and are active (confirmed) now.
// Every sign-up place counts (the Vault, the subscribe page, Kit's own forms). Cached for an hour.
async function kitNewSubscribers(q, start, end) {
  if (!process.env.KIT_API_KEY) return null;
  const key = 'kit_new2:' + start + ':' + end;
  try {
    const rows = await q(`SELECT value FROM analytics_meta WHERE key = $1`, [key]);
    const hit = rows[0] && JSON.parse(rows[0].value);
    if (hit && Date.now() - hit.at < 3600000) return hit.n;
  } catch (e) {}
  const t = await q(`SELECT (($1::date)::timestamp AT TIME ZONE '${TZ}') AS s, (($2::date)::timestamp AT TIME ZONE '${TZ}') AS e`, [start, end]);
  const after = new Date(t[0].s).toISOString(), before = new Date(t[0].e).toISOString();
  let n = 0, cursor = null;
  for (let page = 0; page < 20; page++) {
    const url = 'https://api.kit.com/v4/subscribers?status=active&slim=true&per_page=1000' +
      '&created_after=' + encodeURIComponent(after) + '&created_before=' + encodeURIComponent(before) +
      (cursor ? '&after=' + encodeURIComponent(cursor) : '');
    const r = await fetch(url, { headers: { 'X-Kit-Api-Key': process.env.KIT_API_KEY, Accept: 'application/json' } });
    if (!r.ok) throw new Error('kit ' + r.status);
    const body = await r.json();
    n += (body.subscribers || []).filter(x => !/@dandydesign\.ca$/i.test(x.email_address || '')).length; // her own test sign-ups aren't readers
    if (!body.pagination || !body.pagination.has_next_page) break;
    cursor = body.pagination.end_cursor;
  }
  await q(`INSERT INTO analytics_meta (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
    [key, JSON.stringify({ n, at: Date.now() })]);
  return n;
}

module.exports = async (req, res) => {
  if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return a.send(res, 405); }
  const run = a.getRunner();
  let noTests = '';
  const q = run && ((text, params) => run(text.replace('/*TESTS*/', () => noTests), params));
  if (!q) return a.send(res, 503, { error: 'no database' });
  try { await a.ensureSchema(q); } catch (e) { console.error('analytics schema failed:', e.message); return a.send(res, 503, { error: 'database' }); }
  if (!(await o.isOwner(q, req))) return a.send(res, 401, { error: 'sign in' });
  res.setHeader('Set-Cookie', o.skipCookie(req)); // keep skipping her own visits on the site

  const url = new URL(req.url, 'http://x');
  let period = url.searchParams.get('period') || '7';
  period = OLD_NAMES[period] || period;
  const from = url.searchParams.get('from'), to = url.searchParams.get('to');
  if (!PERIODS.includes(period) || (period === 'custom' && !(validDay(from) && validDay(to)))) period = '7';
  const traffic = ['people', 'all', 'bots'].includes(url.searchParams.get('traffic')) ? url.searchParams.get('traffic') : 'people';
  // Staging reads the live site's real numbers too (her call, Dec 22, 2026: enough real data now); ?env=preview shows staging's own test visits.
  const defaultEnv = /^(production|preview)$/.test(process.env.VERCEL_ENV || '') ? 'production' : (process.env.VERCEL_ENV || 'development');
  const env = ['production', 'preview', 'development'].includes(url.searchParams.get('env')) ? url.searchParams.get('env') : defaultEnv;

  // Kit tags its links with the email's subject. Visits from an email before it was sent (or that's still a draft) are test
  // copies, so they're left out of every number. If Kit doesn't answer, nothing is left out and no letter is named.
  const letters = new Map();
  if (process.env.KIT_API_KEY) {
    const { kitGet } = require('./newsletter');
    await Promise.all(['completed', 'sending', 'scheduled', 'draft'].map(st => kitGet(q, '/broadcasts/stats?status=' + st + '&per_page=25', true)
      .then(b => (b.broadcasts || []).forEach(x => {
        const tag = a.letterKey(x.subject), status = (x.stats && x.stats.status) || st;
        if (!tag) return;
        const sentAt = /^(completed|sending)$/.test(status) && x.send_at && !isNaN(Date.parse(x.send_at)) ? new Date(x.send_at).toISOString() : null;
        const was = letters.get(tag);
        if (!was) letters.set(tag, { subject: x.subject, sentAt });
        else {
          if (was.subject !== x.subject) was.shared = true; // two emails, one tag: can't tell which
          if (sentAt && (!was.sentAt || sentAt < was.sentAt)) was.sentAt = sentAt;
        }
      })).catch(e => console.error('analytics letter names failed:', e.message))));
    // keys are only [a-z0-9] (letterKey) and dates come from toISOString, so both are safe to write into the query
    const rules = [...letters].map(([tag, l]) => `(${a.letterRule(tag, 's.utm_campaign')}` + (l.sentAt ? ` AND s.created_at < '${l.sentAt}'::timestamptz` : '') + ')');
    if (rules.length) noTests = `AND NOT coalesce(s.utm_source IN ('kit', 'convertkit') AND (${rules.join(' OR ')}), false)`;
  }

  // Backstage health and the skipped-browser list. Each fails on its own, never the whole report.
  let skipped = [], check = null, lastVisit = null;
  try { check = await a.readCheck(q, env); } catch (e) { console.error('analytics check read failed:', e.message); }
  try {
    const lv = await q(`SELECT max(last_seen_at) AS at FROM analytics_sessions WHERE env = $1 AND bot_signal IS NULL`, [env]);
    lastVisit = lv[0] && lv[0].at ? new Date(lv[0].at).toISOString() : null;
  } catch (e) { console.error('analytics health read failed:', e.message); }
  try { skipped = await o.skippedBrowsers(q, req); } catch (e) { console.error('analytics skipped list failed:', e.message); }

  const today = albertaDate(), clock = albertaClock();
  const tomorrow = addDays(today, 1);
  // When counting began ("all time" starts there).
  let firstDay = null;
  try {
    const coverage = await q(`SELECT (min(created_at) AT TIME ZONE '${TZ}')::date::text AS first_day FROM analytics_events WHERE env = $1`, [env]);
    firstDay = coverage[0] && coverage[0].first_day;
  } catch (e) { console.error('analytics coverage read failed:', e.message); }
  const w = periodWindow(period, from, to, today, clock, firstDay);
  const { start, live, curFrom, curTo, prevStart, prevFrom, prevTo } = w;
  // The day this began to be counted: nobody can be seen coming back before the day after it.
  let back = { current: null, previous: null, since: null };
  try {
    const pb = [env, traffic, prevStart];
    const [since, c, v] = await Promise.all([
      q(`SELECT (min(created_at) AT TIME ZONE '${TZ}')::date::text AS d FROM analytics_sessions WHERE env = $1 AND visit_days IS NOT NULL`, [env]),
      q(BACK, [...pb, curFrom, curTo, curFrom]), q(BACK, [...pb, prevFrom, prevTo, prevFrom])]);
    back = { current: c[0].n, previous: v[0].n, since: since[0] && since[0].d };
    back.previousComplete = Boolean(w.hasPrev && back.since && back.since < prevStart);
  } catch (e) { console.error('analytics coming back failed:', e.message); }
  // AI lookups: pages an AI tool opened to answer someone. Apart from visits, and never fails the report.
  let ai = null;
  try {
    const [rows, first] = await Promise.all([
      q(`SELECT tool, path, count(*)::int AS n FROM analytics_ai_lookups WHERE env = $1 AND (created_at AT TIME ZONE '${TZ}') >= $2::timestamp
           AND (created_at AT TIME ZONE '${TZ}') < $3::timestamp GROUP BY 1, 2 ORDER BY 3 DESC, 1, 2 LIMIT 500`, [env, curFrom, curTo]),
      q(`SELECT (min(created_at) AT TIME ZONE '${TZ}')::date::text AS d FROM analytics_ai_lookups WHERE env = $1`, [env])]);
    ai = { rows, since: first[0] && first[0].d };
  } catch (e) { console.error('analytics ai lookups failed:', e.message); }
  const span = w.days, lastDay = w.end;                        // lastDay: the last day shown in the chart
  const p = [env, traffic, prevStart];
  const inPeriod = [...p, curFrom, curTo];
  try {
    // The Vault funnel fails on its own, never the whole report.
    let funnel = null;
    try {
      // The trend line is extra: if its query fails, the funnel still shows without it.
      const [fr, stops, link, daily] = await Promise.all([q(FUNNEL, inPeriod), q(STOPS, inPeriod), q(CONFIRM_LINK, inPeriod),
        q(FUNNEL_DAILY, inPeriod).catch(e => { console.error('analytics funnel trend failed:', e.message); return null; })]);
      const byDay = Object.fromEntries((daily || []).map(x => [x.bucket, x]));
      const days = [];
      if (daily) for (let d = start; d <= lastDay; d = addDays(d, 1)) days.push({ key: d, reached: (byDay[d] && byDay[d].reached) || 0, got: (byDay[d] && byDay[d].got) || 0, partial: live && d === today || undefined });
      let kit = null, kitError = false;
      try { kit = await kitNewSubscribers(q, start, addDays(lastDay, 1)); } catch (e) { kitError = true; console.error('analytics kit count failed:', e.message); }
      const r = fr[0] || {};
      funnel = {
        steps: { reached: r.reached || 0, saw: r.saw || 0, started: r.started || 0, submitted: r.submitted || 0,
          gotNew: r.got_new || 0, gotExisting: r.got_existing || 0 },
        ways: {
          saw: { banner: r.saw_banner || 0, popup: r.saw_popup || 0, newsletters: r.saw_newsletters || 0 },
          started: { banner: r.started_banner || 0, popup: r.started_popup || 0, newsletters: r.started_newsletters || 0 },
          submitted: { banner: r.submitted_banner || 0, popup: r.submitted_popup || 0, newsletters: r.submitted_newsletters || 0 }
        },
        stops, daily: days, confirmLink: (link[0] && link[0].n) || 0, kitNew: kit, kitError
      };
    } catch (e) { console.error('analytics funnel failed:', e.message); }

    // One point per day, or per hour for today or yesterday (backstage groups days into weeks or months).
    const SERIES = `${BASE}
         SELECT ${span === 1 ? 'hour AS bucket' : 'day::text AS bucket'},
           (count(DISTINCT session_id) FILTER (WHERE NOT own))::int AS visitors,
           (count(*) FILTER (WHERE kind = 'page'))::int AS views,
           (count(DISTINCT session_id) FILTER (WHERE kind = 'page' AND path = ANY($6)))::int AS vault_visitors,
           (count(*) FILTER (WHERE kind = 'click' AND ${IS_RESOURCE}))::int AS resource_clicks
         FROM ev WHERE lts >= $4::timestamp AND lts < $5::timestamp GROUP BY 1 ORDER BY 1`;
    const [cur, prev, now, series, resources, sources, pages, clicks, hiring, countries, devices, landSteps, landVisits] = await Promise.all([
      q(TOTALS, [...p, curFrom, curTo, VAULT_PATHS]),
      q(TOTALS, [...p, prevFrom, prevTo, VAULT_PATHS]),
      q(TOTALS, [...p, today, tomorrow, VAULT_PATHS]),
      // One bar per day, or per hour when the period is yesterday.
      q(SERIES, [...inPeriod, VAULT_PATHS]),
      q(`${BASE}
         SELECT ${RESOURCE_KEY} AS key, count(*)::int AS n FROM ev
         WHERE kind = 'click' AND ${IS_RESOURCE} AND lts >= $4::timestamp AND lts < $5::timestamp
         GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 50`, inPeriod),
      q(`${BASE}${LANDED}
         SELECT ${SOURCE}, step = 'none' AS quiet, count(*)::int AS n FROM landed GROUP BY 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 ORDER BY n DESC LIMIT 1000`, inPeriod),
      q(`${BASE}
         SELECT path, count(*)::int AS n, round(avg(active_ms))::int AS avg_ms,
           round(avg(scroll_pct))::int AS avg_scroll, round(100.0 * avg((scroll_pct >= 90)::int))::int AS pct_end
         FROM ev WHERE kind = 'page' AND lts >= $4::timestamp AND lts < $5::timestamp
         GROUP BY path ORDER BY n DESC, path LIMIT 50`, inPeriod),
      q(`${BASE}
         SELECT label, target, count(*)::int AS n FROM ev
         WHERE kind = 'click' AND lts >= $4::timestamp AND lts < $5::timestamp
         GROUP BY 1, 2 ORDER BY 3 DESC, 1 LIMIT 50`, inPeriod),
      // Likely hiring: 2+ case studies, or the resume, in one visit. Fetched across both periods and today.
      q(`${BASE}
         SELECT ss.day::text AS day, to_char(ss.lts, 'YYYY-MM-DD HH24:MI:SS') AS lts, to_char(ss.created_at AT TIME ZONE '${TZ}', 'Mon FMDD, FMHH12:MI am') AS at,
           ss.utm_source, ss.utm_campaign, ss.referrer_host, ss.country, ss.city,
           array_remove(array_agg(DISTINCT ev.path) FILTER (WHERE ev.kind = 'page' AND ev.path = ANY($4)), NULL) AS case_studies,
           bool_or(ev.kind = 'click' AND ev.target LIKE '%resume%.pdf') AS resume
         FROM ss JOIN ev ON ev.session_id = ss.id
         GROUP BY ss.id, ss.day, ss.lts, ss.created_at, ss.utm_source, ss.utm_campaign, ss.referrer_host, ss.country, ss.city
         HAVING count(DISTINCT ev.path) FILTER (WHERE ev.kind = 'page' AND ev.path = ANY($4)) >= 2
             OR bool_or(ev.kind = 'click' AND ev.target LIKE '%resume%.pdf')
         ORDER BY ss.created_at DESC LIMIT 500`, [...p, CASE_STUDIES]),
      q(`${BASE}
         SELECT coalesce(country, 'unknown') AS name, count(*)::int AS n FROM ss
         WHERE NOT own AND lts >= $4::timestamp AND lts < $5::timestamp GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 50`, inPeriod),
      q(`${BASE}
         SELECT coalesce(device, 'unknown') AS name, count(*)::int AS n FROM ss
         WHERE NOT own AND lts >= $4::timestamp AND lts < $5::timestamp GROUP BY 1 ORDER BY 2 DESC`, inPeriod),
      // After they land: each landing page with what its visits did next, then its latest visits.
      q(`${BASE}${LANDED}
         SELECT start AS path, step, next[1] AS next, count(*)::int AS n FROM landed GROUP BY 1, 2, 3`, inPeriod),
      q(`${BASE}${LANDED},
         latest AS (SELECT *, row_number() OVER (PARTITION BY start ORDER BY created_at DESC) AS nth FROM landed)
         SELECT to_char(lts, 'Mon FMDD, FMHH12:MI am') AS at, start AS path, step, next, device, country,
           ${SOURCE}, step = 'none' AS quiet, ms, clicks
         FROM latest WHERE nth <= ${PER_PAGE} ORDER BY created_at DESC LIMIT 1000`, inPeriod)
    ]);

    // Zero-filled chart buckets.
    const buckets = [];
    const byKey = Object.fromEntries(series.map(r => [String(r.bucket), r]));
    const nowHour = Number(clock.slice(0, 2));
    if (span === 1) for (let h = 0; h < (live ? nowHour + 1 : 24); h++) buckets.push({ key: String(h), ...pickSeries(byKey[String(h)]), partial: live && h === nowHour || undefined });
    else for (let d = start; d <= lastDay; d = addDays(d, 1)) buckets.push({ key: d, ...pickSeries(byKey[d]), partial: live && d === today || undefined });

    const within = (h, from, to) => h.lts >= (from.length === 10 ? from + ' 00:00:00' : from) && h.lts < (to.length === 10 ? to + ' 00:00:00' : to);
    const count = (from, to) => hiring.filter(h => within(h, from, to)).length;
    const totals = (r, hires) => ({ visitors: r.visitors, views: r.views, vaultVisitors: r.vault_visitors,
      resourceClicks: r.resource_clicks, hiring: hires });

    // A letter is named only when its tag matches one sent letter in Kit.
    const detailName = r => {
      const hits = /^(kit|convertkit)$/i.test(r.utm_source || '') ? [...letters].filter(([key]) => a.isLetterTag(key, r.utm_campaign)).map(x => x[1]) : [];
      const l = hits.length === 1 && hits[0]; // two emails could match: can't tell which
      return l && l.sentAt && !l.shared ? 'letter: ' + l.subject : a.sourceDetail(r.utm_source, r.utm_campaign, r.referrer_host, r.via);
    };

    // One visit's source in the words the sources card uses: "Google search", "LinkedIn (contact: portfolio)".
    const cameFrom = r => {
      const { channel: c, raw } = a.sourceOf(r), d = detailName(raw);
      if (/^unknown/.test(c)) return 'unknown';
      if (d === c || d === 'other LinkedIn links') return c;
      return /^(search|AI assistants|other sites|other tagged links)$/.test(c) ? d : c + ' (' + d + ')';
    };

    // Sources: channels (LinkedIn, search…) with their parts, and the finer list (each /go link or site).
    const chan = new Map(), detail = new Map(), codes = new Map();
    for (const r of sources) {
      const { channel: c, raw, back } = a.sourceOf(r), unknown = /^unknown/.test(c);
      // someone back with no new clue goes under the source they last came from, on a line of its own (with the site's
      // name where the group holds different sites)
      const dname = c + ' \u00b7 ' + (unknown ? c : !back ? detailName(raw) : /^(AI assistants|other sites|other tagged links)$/.test(c) ? detailName(raw) + ', came back later' : 'came back later');
      const ch = chan.get(c) || { name: c, n: 0, parts: new Map() };
      ch.n += r.n; ch.parts.set(dname, (ch.parts.get(dname) || 0) + r.n); chan.set(c, ch);
      detail.set(dname, (detail.get(dname) || 0) + r.n);
      const code = back ? '' : a.sourceCode(r.utm_source, r.utm_campaign); if (code) codes.set(dname, code);
    }
    const byN = (x, y) => y.n - x.n || (x.name < y.name ? -1 : 1);
    // Landing pages: visits, then how many went on (and to which page first), clicked a link, stayed, or did nothing.
    const land = new Map();
    for (const r of landSteps) {
      const x = land.get(r.path) || { path: r.path, n: 0, page: 0, link: 0, stayed: 0, none: 0, next: [] };
      x.n += r.n; x[r.step] += r.n; if (r.step === 'page') x.next.push({ name: r.next, n: r.n });
      land.set(r.path, x);
    }
    const landPages = [...land.values()].sort((x, y) => y.n - x.n || (String(x.path) < String(y.path) ? -1 : 1)).slice(0, 50);
    landPages.forEach(x => x.next.sort(byN));
    const channels = [...chan.values()].map(ch => ({ name: ch.name, n: ch.n, parts: ch.parts.size })).sort(byN);
    const sourceDetails = [...detail].map(([name, n]) => ({ name, n, code: codes.get(name) || undefined })).sort(byN).slice(0, 50);
    const fromLabel = h => {
      const c = a.channelOf(h.utm_source, h.referrer_host), d = a.sourceDetail(h.utm_source, h.utm_campaign, h.referrer_host);
      return c === 'unknown' ? c : c + ' (' + d + ')';
    };

    return a.send(res, 200, {
      env, traffic, period, today, start, prevStart, prevEnd: w.prevEnd, days: span, timezone: 'Alberta Time', firstDay,
      // The earlier period only counts as real when tracking had started by its first day.
      previousComplete: Boolean(w.hasPrev && firstDay && firstDay <= prevStart),
      back, lastDay, live, asOf: live ? clock.slice(0, 5) : null,
      current: totals(cur[0], count(curFrom, curTo)),
      previous: totals(prev[0], count(prevFrom, prevTo)),
      todaySoFar: totals(now[0], count(today, tomorrow)),
      chart: { unit: span === 1 ? 'hour' : 'day', buckets },
      landings: { pages: landPages, visits: landVisits.map(v => ({ at: v.at, path: v.path, source: cameFrom(v), back: a.sourceOf(v).back, device: v.device, country: v.country,
        step: v.step, next: v.next || [], ms: v.ms, clicks: v.clicks })) },
      ai, resources, channels, sourceDetails, pages, clicks, countries, devices, skipped, check, lastVisit, funnel, notes: require('./_notes'),
      hiring: hiring.filter(h => within(h, curFrom, curTo)).slice(0, 50).map(h => ({ at: h.at, source: fromLabel(h),
        country: h.country, city: h.city, caseStudies: h.case_studies || [], resume: h.resume === true }))
    });
  } catch (e) {
    console.error('analytics report failed:', e.message);
    return a.send(res, 500, { error: 'report' });
  }
};

// Shared with newsletter.js, so both read periods the same way.
module.exports.helpers = { TZ, PERIODS, OLD_NAMES, validDay, periodWindow, albertaDate, albertaClock, addDays, daysBetween };
