// Shared helpers for first-party site analytics (api/analytics/collect.js; the dashboard comes in stage 2).
// Files starting with "_" are not deployed as their own endpoints.
//
// Database: Neon Postgres from the Vercel Marketplace, connected to this project with the prefix
// ANALYTICS_ (Production + Preview). Only ANALYTICS_DATABASE_URL is read here. Emilie manages it in
// Vercel; never print or log it.
//
// What is stored: a random tab-session ID, page events (path, cumulative active time, max scroll %),
// named clicks (a label plus a hostname or same-site path), the first external referrer hostname,
// allowlisted utm_source / utm_campaign, a coarse device group, Vercel's country/region/city headers,
// a bot signal, how many days the browser has visited and when it was last here (from a note the browser keeps; no ID),
// a clue for visits with no tag or referrer (via: which app they tapped in, an older vault link, or
// another of her own pages; fixed words only), the last known source and whether the browser was here before (from
// notes the browser keeps; no ID), whether the visit came from a data centre (yes or no), and Vault funnel steps (a fixed step word plus a fixed detail word: banner or popup, new or existing,
// or why it stopped). Apart from visits: AI lookups (which AI tool opened which page to answer someone, and when). Never stored: IP addresses, user agents, query strings, emails or typed text.
// Rows are kept for one year (Emilie's call, Dec 18, 2026), then pruned once a day.

const RETENTION_DAYS = 365;
const INITIAL_ACTIVE_ALLOWANCE_MS = 30000; // a first snapshot can already hold one heartbeat of time
const MAX_BODY_BYTES = 16384;
const MAX_EVENTS = 50;

const { isDatacenter } = require('./_datacenter');

// ---------- database ----------

let runQuery = null; // (text, params) => Promise<rows>. Tests swap it with setQueryRunner().

function getRunner() {
  if (runQuery) return runQuery;
  const url = process.env.ANALYTICS_DATABASE_URL;
  if (!url) return null;
  const { neon } = require('@neondatabase/serverless');
  const sql = neon(url);
  runQuery = (text, params) => sql.query(text, params || []);
  return runQuery;
}

function setQueryRunner(fn) {
  runQuery = fn;
  schemaReady = null;
}

// Idempotent schema. Each statement is safe to run on every cold start. To change the schema later,
// append new statements here (never edit or drop existing ones) and bump SCHEMA_VERSION.
const SCHEMA_VERSION = 7;
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS analytics_sessions (
     id            text PRIMARY KEY,
     env           text NOT NULL,
     created_at    timestamptz NOT NULL DEFAULT now(),
     last_seen_at  timestamptz NOT NULL DEFAULT now(),
     landing_path  text,
     referrer_host text,
     utm_source    text,
     utm_campaign  text,
     device        text,
     country       text,
     region        text,
     city          text,
     bot_signal    text,
     interacted    boolean NOT NULL DEFAULT false
   )`,
  `CREATE TABLE IF NOT EXISTS analytics_events (
     id            text PRIMARY KEY,
     session_id    text NOT NULL,
     env           text NOT NULL,
     kind          text NOT NULL,
     path          text NOT NULL,
     label         text,
     target        text,
     active_ms     integer NOT NULL DEFAULT 0,
     scroll_pct    smallint NOT NULL DEFAULT 0,
     created_at    timestamptz NOT NULL DEFAULT now(),
     updated_at    timestamptz NOT NULL DEFAULT now()
   )`,
  `CREATE INDEX IF NOT EXISTS analytics_events_created_idx ON analytics_events (created_at)`,
  `CREATE INDEX IF NOT EXISTS analytics_events_session_idx ON analytics_events (session_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS analytics_sessions_created_idx ON analytics_sessions (created_at)`,
  `CREATE TABLE IF NOT EXISTS analytics_meta (key text PRIMARY KEY, value text NOT NULL)`,
  `INSERT INTO analytics_meta (key, value) VALUES ('schema_version', '${SCHEMA_VERSION}')
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
  `INSERT INTO analytics_meta (key, value) VALUES ('last_prune', '1970-01-01T00:00:00Z')
     ON CONFLICT (key) DO NOTHING`,
  // v2 (Dec 18, 2026): owner sign-in sessions for the dashboard. Only a SHA-256 hash of the token is stored.
  `CREATE TABLE IF NOT EXISTS analytics_owner_sessions (
     token_hash  text PRIMARY KEY,
     created_at  timestamptz NOT NULL DEFAULT now(),
     expires_at  timestamptz NOT NULL
   )`,
  // v3 (Dec 18, 2026): which browser each owner sign-in is, so backstage can list where her visits are skipped.
  `ALTER TABLE analytics_owner_sessions ADD COLUMN IF NOT EXISTS browser text`,
  `ALTER TABLE analytics_owner_sessions ADD COLUMN IF NOT EXISTS last_seen_at timestamptz`,
  // v4: which site each sign-in is on (staging and live share this database; each sets its own skip cookie).
  `ALTER TABLE analytics_owner_sessions ADD COLUMN IF NOT EXISTS env text`,
  // v5 (Dec 24, 2026): people coming back. How many different days this browser has visited, and the last one before this
  // visit. Only on the first visit of a day; empty on the rest and on visits from before this was counted.
  `ALTER TABLE analytics_sessions ADD COLUMN IF NOT EXISTS visit_days integer`,
  `ALTER TABLE analytics_sessions ADD COLUMN IF NOT EXISTS prev_visit_day date`,
  // v6 (Dec 24, 2026): a clue about where a visit came from when it has no tag and no referrer.
  `ALTER TABLE analytics_sessions ADD COLUMN IF NOT EXISTS via text`,
  // v7 (Dec 24, 2026): for a visit with no source of its own, the last one this browser came from; whether the browser was
  // here before; whether the address is a data centre's (never the address itself). And AI lookups, apart from visits.
  `ALTER TABLE analytics_sessions ADD COLUMN IF NOT EXISTS from_source text`,
  `ALTER TABLE analytics_sessions ADD COLUMN IF NOT EXISTS from_campaign text`,
  `ALTER TABLE analytics_sessions ADD COLUMN IF NOT EXISTS from_ref text`,
  `ALTER TABLE analytics_sessions ADD COLUMN IF NOT EXISTS from_via text`,
  `ALTER TABLE analytics_sessions ADD COLUMN IF NOT EXISTS been_here boolean`,
  `ALTER TABLE analytics_sessions ADD COLUMN IF NOT EXISTS datacenter boolean`,
  `CREATE TABLE IF NOT EXISTS analytics_ai_lookups (
     id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
     env         text NOT NULL,
     tool        text NOT NULL,
     path        text NOT NULL,
     created_at  timestamptz NOT NULL DEFAULT now()
   )`,
  `CREATE INDEX IF NOT EXISTS analytics_ai_lookups_created_idx ON analytics_ai_lookups (created_at)`
];

let schemaReady = null;
function ensureSchema(q) {
  if (!schemaReady) {
    schemaReady = (async () => { for (const s of SCHEMA) await q(s); })();
    schemaReady.catch(() => { schemaReady = null; }); // try again on the next request
  }
  return schemaReady;
}

// At most once a day, across all function instances: the conditional UPDATE lets only one win.
async function maybePrune(q) {
  const won = await q(
    `UPDATE analytics_meta SET value = $1 WHERE key = 'last_prune' AND value::timestamptz < now() - interval '1 day' RETURNING key`,
    [new Date().toISOString()]
  );
  if (!won.length) return false;
  await q(`DELETE FROM analytics_events WHERE created_at < now() - ($1 || ' days')::interval`, [String(RETENTION_DAYS)]);
  await q(
    `DELETE FROM analytics_sessions s WHERE s.last_seen_at < now() - ($1 || ' days')::interval
       AND NOT EXISTS (SELECT 1 FROM analytics_events e WHERE e.session_id = s.id)`,
    [String(RETENTION_DAYS)]
  );
  await q(`DELETE FROM analytics_owner_sessions WHERE expires_at < now()`);
  await q(`DELETE FROM analytics_ai_lookups WHERE created_at < now() - ($1 || ' days')::interval`, [String(RETENTION_DAYS)]);
  return true;
}

// ---------- request checks ----------

// Hosts allowed to send events: the live site and this project's Vercel previews (staging).
function allowedHost(host) {
  if (!host) return false;
  host = host.toLowerCase().split(':')[0];
  if (host === 'dandydesign.ca' || host === 'www.dandydesign.ca' || host === 'backstage.dandydesign.ca') return true;
  if (/^portfolio-[a-z0-9-]+-dandydesign\.vercel\.app$/.test(host)) return true; // team renamed Dec 18, 2026
  if (!process.env.VERCEL && (host === 'localhost' || host === '127.0.0.1')) return true; // local tests only
  return false;
}

// Same-origin only. Browsers send Origin and/or Sec-Fetch-Site on these POSTs; a request with neither
// is not from our tracking script. (Not bot protection: non-browsers can forge headers.)
function sameOrigin(req) {
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '');
  if (!allowedHost(host)) return false;
  const site = req.headers['sec-fetch-site'];
  if (site && site !== 'same-origin') return false;
  const origin = req.headers.origin;
  if (origin) {
    let o;
    try { o = new URL(origin); } catch (e) { return false; }
    if (o.host.toLowerCase() !== host.toLowerCase()) return false;
  }
  return Boolean(origin || site);
}

function optedOut(req) {
  if (req.headers['dnt'] === '1' || req.headers['sec-gpc'] === '1') return true;
  return /(^|;\s*)em_skip=1(;|$)/.test(String(req.headers.cookie || '')); // Emilie's own browsers
}

function clientIp(req) {
  return String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
}

// Best-effort limit per network address, per function instance (a speed bump, not a wall).
// A tab sends a batch about every 15 seconds, so 90 per 10 minutes covers a few open tabs.
const hits = new Map();
function tooMany(key, max, windowMs) {
  const now = Date.now();
  const list = (hits.get(key) || []).filter(t => now - t < windowMs);
  list.push(now);
  hits.set(key, list);
  if (hits.size > 5000) hits.clear();
  return list.length > max;
}

// ---------- validation ----------

const ID_RE = /^[A-Za-z0-9_-]{16,64}$/;
const LABEL_RE = /^[a-z0-9][a-z0-9:_.-]{0,79}$/;
const HOST_RE = /^(?=.{1,253}$)[a-z0-9-]+(\.[a-z0-9-]+)+$/;
const TAG_RE = /^[a-z0-9_.-]{1,120}$/; // long enough for a letter's subject plus Kit's ID
const VIA_FROM_PAGE = new Set(['own-site', 'vault-link']); // what track.js may send; app names are read here, from the browser
// The Vault funnel (backstage's "vault funnel" panel): steps, and the one detail word each can carry.
const SEARCH_PLACES = new Set(['newsletters']);
const SEARCH_OUTCOMES = new Set(['results', 'none']);
const VAULT_STEPS = new Set(['locked-view', 'ask-seen', 'field-start', 'submit', 'result', 'stop', 'popup-close', 'resend', 'no-cookies']);
const VAULT_DETAILS = new Set(['banner', 'popup', 'newsletters', 'new', 'existing', 'format', 'bot-check', 'too-many', 'error', 'undeliverable', 'sent', 'used']); // newsletters: the newsletter popup or signup card (Dec 21, 2026)

function cleanPath(value) {
  if (typeof value !== 'string' || value[0] !== '/' || value.length > 200) return null;
  let p = value.split(/[?#]/)[0].toLowerCase();
  try { p = decodeURIComponent(p); } catch (e) { return null; }
  p = p.replace(/\/index\.html$/, '/').replace(/\/{2,}/g, '/');
  if (p.length > 1) p = p.replace(/\/$/, '');
  if (!/^\/[a-z0-9/_.-]*$/.test(p) || p.length > 120) return null;
  return p;
}

function cleanHost(value) {
  if (typeof value !== 'string') return null;
  const h = value.toLowerCase().replace(/^www\./, '');
  return HOST_RE.test(h) ? h : null;
}

function cleanTag(value) {
  if (typeof value !== 'string') return null;
  // Kit's automatic email tags can hold spaces or capitals (a campaign may be the email's subject):
  // fold them into a short slug instead of dropping them (Dec 20, 2026).
  const t = value.trim().toLowerCase().replace(/[^a-z0-9_.-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 120).replace(/-+$/, '');
  return TAG_RE.test(t) ? t : null;
}
// Kit's campaign tag is the email's subject followed by an ID ("newsletter1234"). Compared by letters and numbers only, so
// it doesn't matter how Kit writes spaces and punctuation. letterKey is only ever [a-z0-9], so it's safe inside a query.
const letterKey = subject => String(subject || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const letterRule = (key, column) => `regexp_replace(coalesce(${column}, ''), '[^a-z0-9]', '', 'g') ~ '^${key}[0-9]*$'`;
function isLetterTag(key, campaign) {
  const c = letterKey(campaign);
  return Boolean(key) && c.startsWith(key) && /^[0-9]*$/.test(c.slice(key.length));
}

function cleanInt(value, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.min(max, Math.max(min, Math.round(n)));
}

// The browser's note about earlier days: { days, prev }. Anything that doesn't add up counts as no note.
function cleanNote(n, prev) {
  if (n === 1) return { days: 1, prev: null };
  if (!Number.isInteger(n) || n < 2 || n > 366 || typeof prev !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(prev)) return { days: null, prev: null };
  const t = Date.parse(prev + 'T12:00:00Z'), age = (Date.now() - t) / 86400000;
  if (isNaN(t) || new Date(t).toISOString().slice(0, 10) !== prev || age < 0 || age > 367) return { days: null, prev: null };
  return { days: n, prev };
}

// Returns { batch } or { error }. Unknown fields are ignored; bad events reject the whole batch so a
// broken client shows up in logs instead of quietly half-recording.
function parseBatch(body) {
  if (typeof body === 'string') {
    if (body.length > MAX_BODY_BYTES) return { error: 'too large' };
    try { body = JSON.parse(body); } catch (e) { return { error: 'not json' }; }
  }
  if (!body || typeof body !== 'object') return { error: 'empty' };
  if (JSON.stringify(body).length > MAX_BODY_BYTES) return { error: 'too large' };
  if (body.v !== 1) return { error: 'version' };
  if (!ID_RE.test(String(body.sid || ''))) return { error: 'session' };
  if (!Array.isArray(body.events) || !body.events.length || body.events.length > MAX_EVENTS) return { error: 'events' };

  const events = [];
  for (const e of body.events) {
    if (!e || typeof e !== 'object' || !ID_RE.test(String(e.id || ''))) return { error: 'event id' };
    const path = cleanPath(e.path);
    if (!path) return { error: 'path' };
    if (e.kind === 'page') {
      events.push({
        id: e.id, kind: 'page', path, label: null, target: null,
        activeMs: cleanInt(e.activeMs, 0, 86400000) || 0,
        scroll: cleanInt(e.scroll, 0, 100) || 0
      });
    } else if (e.kind === 'click') {
      const label = typeof e.label === 'string' && LABEL_RE.test(e.label) ? e.label : null;
      if (!label) return { error: 'label' };
      let target = null;
      if (e.host != null) { target = cleanHost(e.host); if (!target) return { error: 'host' }; }
      else if (e.to != null) { target = cleanPath(e.to); if (!target) return { error: 'to' }; }
      events.push({ id: e.id, kind: 'click', path, label, target, activeMs: 0, scroll: 0 });
    } else if (e.kind === 'vault') {
      // Vault funnel steps (Dec 20, 2026). Only these fixed words are accepted.
      if (!VAULT_STEPS.has(e.label)) return { error: 'step' };
      if (e.target != null && !VAULT_DETAILS.has(e.target)) return { error: 'step detail' };
      events.push({ id: e.id, kind: 'vault', path, label: e.label, target: e.target || null, activeMs: 0, scroll: 0 });
    } else if (e.kind === 'search') {
      // A search on the site (Dec 21, 2026): where, and whether it found anything. Never the words typed.
      if (!SEARCH_PLACES.has(e.label)) return { error: 'search' };
      if (e.target != null && !SEARCH_OUTCOMES.has(e.target)) return { error: 'search outcome' };
      events.push({ id: e.id, kind: 'search', path, label: e.label, target: e.target || null, activeMs: 0, scroll: 0 });
    } else {
      return { error: 'kind' };
    }
  }

  return {
    batch: {
      sid: body.sid,
      ref: body.ref == null ? null : cleanHost(body.ref),
      utmSource: body.us == null ? null : cleanTag(body.us),
      utmCampaign: body.uc == null ? null : cleanTag(body.uc),
      via: VIA_FROM_PAGE.has(body.via) ? body.via : null,
      note: cleanNote(body.vn, body.vp),
      // The last source this browser came from (track.js sends it only when the visit has none of its own).
      from: { source: body.fs == null ? null : cleanTag(body.fs), campaign: body.fc == null ? null : cleanTag(body.fc),
        ref: body.fr == null ? null : cleanHost(body.fr), via: body.fv === 'vault-link' ? body.fv : null },
      beenHere: typeof body.bk === 'boolean' ? body.bk : null,
      automated: body.wd === true, // the browser says a script is driving it (navigator.webdriver)
      interacted: body.it === true,
      check: body.check === true, // the daily self-check's test visit: stored apart (env 'check'), never counted
      events
    }
  };
}

// ---------- context from trusted headers (read, never stored raw) ----------

function deviceGroup(ua) {
  if (/ipad|tablet|kindle|silk|playbook|(android(?!.*mobile))/i.test(ua)) return 'tablet';
  if (/mobi|iphone|ipod|android|blackberry|opera mini|iemobile/i.test(ua)) return 'mobile';
  return ua ? 'desktop' : null;
}

// Where a visit came from, grouped into channels (her call, Dec 18, 2026: LinkedIn often arrives with no
// referrer, so tagged /go links plus grouping). Tags win over the referrer. Labels are for backstage.
// AI tools, by the site or app a click came from, or the tag they add themselves (ChatGPT adds utm_source=chatgpt.com).
// Claude rarely says so: its clicks mostly arrive with no clue at all.
const AI_SITES = [
  ['ChatGPT', /^(chatgpt\.com|chat\.openai\.com|com\.openai\.chatgpt)$/, /^(chatgpt|openai)(\.com)?$/],
  ['Claude', /^(claude\.ai|claude\.com|com\.anthropic\.claude)$/, /^(claude(\.ai|\.com)?|anthropic)$/],
  ['Perplexity', /(^|\.)perplexity\.ai$|^ai\.perplexity\.app\.android$/, /^perplexity(\.ai)?$/],
  ['Gemini', /^gemini\.google\.com$|^com\.google\.android\.apps\.bard$/, /^gemini(\.google\.com)?$/],
  ['Copilot', /^copilot\.(microsoft\.com|cloud\.microsoft|com)$|^com\.microsoft\.copilot$/, /^copilot(\.com|\.microsoft\.com)?$/],
  ['Grok', /^(grok\.com|x\.ai)$/, /^grok(\.com)?$/], ['Meta AI', /^(www\.)?meta\.ai$/, /^meta\.ai$/],
  ['Mistral', /^chat\.mistral\.ai$/, /^mistral(\.ai)?$/], ['DeepSeek', /^chat\.deepseek\.com$/, /^deepseek(\.com)?$/],
  ['NotebookLM', /^notebooklm\.google\.com$/, /^notebooklm$/], ['Duck.ai', /^duck\.ai$/, /^duck\.ai$/]
];
const aiFromTag = tag => (AI_SITES.find(x => x[2].test(tag || '')) || [])[0] || null;
const aiFromSite = ref => (AI_SITES.find(x => x[1].test(ref || '')) || [])[0] || null;
// AI tools that open a page because someone asked them something (not their training or search crawlers), by the name
// they give. Keep the names in vercel.json's rule for /api/ai-page the same as these.
const AI_LOOKUPS = [['ChatGPT', /ChatGPT-User/i], ['Claude', /Claude-User/i], ['Claude, browsing for someone', /Claude-Agent/i],
  ['Perplexity', /Perplexity-User/i], ['Mistral', /MistralAI-User/i], ['DuckDuckGo', /DuckAssistBot/i], ['Meta AI', /Meta-ExternalFetcher/i]];
const aiTool = ua => (AI_LOOKUPS.find(x => x[1].test(String(ua || ''))) || [])[0] || null;
async function recordLookup(q, tool, path) {
  await q(`INSERT INTO analytics_ai_lookups (env, tool, path) VALUES ($1, $2, $3)`, [process.env.VERCEL_ENV || 'development', tool, path]);
}
const CHANNEL_RULES = [
  ['LinkedIn', /(^|\.)linkedin\.com$|^lnkd\.in$|^com\.linkedin\.android$/],
  ['AI assistants', { test: aiFromSite }],
  ['email', /(^|\.)kit\.com$|(^|\.)convertkit\.com$|^mail\.google\.com$|^outlook\.(live|office|office365)\.com$|^mail\.yahoo\.com$|^com\.google\.android\.gm$/],
  ['search', /(^|\.)google\.[a-z.]+$|(^|\.)bing\.com$|^duckduckgo\.com$|^search\.yahoo\.com$|(^|\.)ecosia\.org$|^search\.brave\.com$|(^|\.)yandex\.[a-z]+$|^com\.google\.android\.googlequicksearchbox$/]
];
// Apps that open links in their own browser, which says which app it is (LinkedIn's: "[LinkedInApp]"). Used only when a
// visit has no tag and no referrer. Only the app's name is kept, never the browser details it was read from.
const APPS = [
  ['linkedin-app', /\[?LinkedInApp\]?/], ['instagram-app', /\bInstagram\b/], ['threads-app', /\bBarcelona\b/],
  ['facebook-app', /\bFBAN\/|\bFBAV\/|\bFB_IAB\//], ['tiktok-app', /musical_ly|BytedanceWebview|\bTikTok\b/i],
  ['pinterest-app', /\bPinterest\//], ['snapchat-app', /\bSnapchat\//], ['x-app', /\bTwitter for iP|\bTwitterAndroid\b/]
];
const APP_NAMES = { 'instagram-app': 'Instagram', 'threads-app': 'Threads', 'facebook-app': 'Facebook', 'tiktok-app': 'TikTok',
  'pinterest-app': 'Pinterest', 'snapchat-app': 'Snapchat', 'x-app': 'X' };
function appOf(ua) { for (const [name, re] of APPS) if (re.test(ua)) return name; return null; }
const VAULT_LINK = 'older email or vault link'; // the same key was in old letters, old welcome emails and an old Gumroad address
function channelOf(utmSource, ref, via) {
  if (utmSource) {
    if (aiFromTag(utmSource)) return 'AI assistants';
    if (/^(linkedin|li)$/.test(utmSource)) return 'LinkedIn';
    if (/newsletter|kit|email/.test(utmSource)) return 'email';
    if (utmSource === 'resume') return 'resume';
    // Her own profiles on other sites (short links in api/_go-links.json): grouped with the sites they're on.
    if (/^(gumroad|passionfroot|adplist|lottiefiles)$/.test(utmSource)) return 'other sites';
    return 'other tagged links';
  }
  if (!ref) return via === 'linkedin-app' ? 'LinkedIn' : via === 'vault-link' ? VAULT_LINK : APP_NAMES[via] ? 'other sites' : 'unknown';
  for (const [name, re] of CHANNEL_RULES) if (re.test(ref)) return name;
  return 'other sites';
}
// Where a visit came from, with what the browser remembers when the visit itself gives no clue (Emilie's yes, Dec 24,
// 2026; Google Analytics does the same and calls it "last non-direct click"): { channel, detail(), back }. When nothing is
// known, "unknown" says what it can: someone who came back, or a visit with no scroll or click (quiet).
const UNKNOWN_BACK = 'unknown: came back', UNKNOWN_QUIET = 'unknown: no scroll or click';
function sourceOf(r) {
  const channel = channelOf(r.utm_source, r.referrer_host, r.via);
  if (channel !== 'unknown') return { channel, raw: r, back: false };
  const raw = { utm_source: r.from_source, utm_campaign: r.from_campaign, referrer_host: r.from_ref, via: r.from_via };
  const was = channelOf(raw.utm_source, raw.referrer_host, raw.via);
  if (was !== 'unknown') return { channel: was, raw, back: true };
  return { channel: r.been_here ? UNKNOWN_BACK : r.quiet ? UNKNOWN_QUIET : channel, raw: r, back: Boolean(r.been_here) };
}
// The finer label inside a channel: the /go link's name, or the site.
const GO_LINKS = require('./_go-links.json');
const GO_NAMES = new Set(Object.keys(GO_LINKS).filter(k => k !== '_about'));
// The short link's own name ("go/<name>"), shown on hover beside its label; '' for anything else.
function sourceCode(utmSource, utmCampaign) { return utmSource && utmCampaign && GO_NAMES.has(utmCampaign) ? 'go/' + utmCampaign : ''; }
// Plain names for the places people click from (her ask, Dec 22, 2026: "plain, simple, and easy to understand").
// Any site not listed shows its own address.
const SITE_NAMES = [
  // the app, the website and lnkd.in are all just LinkedIn (hers, Dec 22: "who cares if it was the Android app")
  ['other LinkedIn links', /(^|\.)linkedin\.com$|^lnkd\.in$|^com\.linkedin\.android$/],
  ['Google search', /^(www\.)?google\.[a-z.]+$|^com\.google\.android\.googlequicksearchbox$/], ['Bing search', /(^|\.)bing\.com$/],
  ['DuckDuckGo search', /^duckduckgo\.com$/], ['Yahoo search', /^search\.yahoo\.com$/], ['Ecosia search', /(^|\.)ecosia\.org$/],
  ['Brave search', /^search\.brave\.com$/], ['Yandex search', /(^|\.)yandex\.[a-z]+$/],
  ['Gmail', /^mail\.google\.com$|^com\.google\.android\.gm$/], ['Outlook', /^outlook\.(live|office|office365)\.com$/], ['Yahoo Mail', /^mail\.yahoo\.com$/]
];
function sourceDetail(utmSource, utmCampaign, ref, via) {
  if (utmSource) {
    // A /go link: its plain-English label (where it's pasted, her ask Dec 21, 2026), else "go/<name>".
    if (utmCampaign && GO_NAMES.has(utmCampaign)) return GO_LINKS[utmCampaign].label || ('go/' + utmCampaign +
      (/^(linkedin|li)$/.test(utmSource) || utmCampaign.indexOf(utmSource) === 0 ? '' : ', ' + utmSource));
    // Kit's automatic email tags. Only report.js can say which email (it matches the tag to a sent letter in Kit); without a
    // match it stays unnamed, never a guess from the tag (Emilie, Dec 22, 2026: accuracy first).
    if (/^(kit|convertkit)$/i.test(utmSource)) return 'an email, name not known';
    if (aiFromTag(utmSource)) return aiFromTag(utmSource);
    // Any other tagged link: "<source> · <campaign>".
    return utmSource + (utmCampaign ? ' · ' + utmCampaign : '');
  }
  if (!ref) return via === 'linkedin-app' ? 'other LinkedIn links' : via === 'vault-link' ? VAULT_LINK : APP_NAMES[via] || 'unknown';
  if (aiFromSite(ref)) return aiFromSite(ref);
  for (const [name, re] of SITE_NAMES) if (re.test(ref)) return name;
  return ref.replace(/^www\./, '');
}

// The daily self-check's saved result (api/analytics/check.js writes it, backstage reads it).
// Staging and the live site share one database, so each keeps its own.
const checkKey = env => 'last_check:' + (env || process.env.VERCEL_ENV || 'development');
async function readCheck(q, env) {
  const rows = await q(`SELECT value FROM analytics_meta WHERE key = $1`, [checkKey(env)]);
  try { return rows[0] ? JSON.parse(rows[0].value) : null; } catch (e) { return null; }
}

// "Chrome · Mac", "Safari · iPhone", "Claude app · Mac": a readable name for one of Emilie's own browsers.
function browserLabel(ua) {
  ua = String(ua || '');
  if (!ua) return null;
  const app = /Claude\//.test(ua) ? 'Claude app'
    : /Edg(e|A|iOS)?\//.test(ua) ? 'Edge'
    : /SamsungBrowser/.test(ua) ? 'Samsung Internet'
    : /Firefox|FxiOS/.test(ua) ? 'Firefox'
    : /Chrome|CriOS/.test(ua) ? 'Chrome'
    : /Safari/.test(ua) ? 'Safari' : 'Browser';
  const os = /iPhone|iPod/.test(ua) ? 'iPhone'
    : /iPad/.test(ua) ? 'iPad'
    : /Android/.test(ua) ? 'Android'
    : /Mac OS X|Macintosh/.test(ua) ? 'Mac'
    : /Windows/.test(ua) ? 'Windows'
    : /Linux|CrOS/.test(ua) ? 'Linux' : 'other device';
  return app + ' · ' + os;
}

// A short, explainable bot signal from the user agent, evaluated here and then discarded.
function botSignal(ua) {
  if (!ua) return 'no user agent';
  if (/headlesschrome|phantomjs|puppeteer|playwright|selenium|webdriver/i.test(ua)) return 'automation in user agent';
  if (/-(agent|user)\/\d/i.test(ua)) return 'AI agent in user agent'; // Claude-Agent/1.0: an AI browsing for someone
  if (/bot|crawler|spider|crawling|slurp|facebookexternalhit|preview|monitor|lighthouse|pingdom|curl|wget|python-requests|axios|node-fetch|go-http/i.test(ua)) return 'crawler pattern in user agent';
  return null;
}

function headerText(req, name, max) {
  const raw = req.headers[name];
  if (!raw) return null;
  let v;
  try { v = decodeURIComponent(String(raw)); } catch (e) { v = String(raw); }
  v = v.trim();
  return v && v.length <= max ? v : null;
}

function context(req) {
  const ua = String(req.headers['user-agent'] || '');
  return {
    env: process.env.VERCEL_ENV || 'development',
    device: deviceGroup(ua),
    bot: botSignal(ua),
    datacenter: isDatacenter(clientIp(req)),
    app: appOf(ua),
    country: headerText(req, 'x-vercel-ip-country', 2),
    region: headerText(req, 'x-vercel-ip-country-region', 8),
    city: headerText(req, 'x-vercel-ip-city', 80)
  };
}

// ---------- writes ----------

async function record(q, batch, ctx) {
  const landing = batch.events.find(e => e.kind === 'page');
  // The clue only matters when there's no tag or referrer. The app they tapped in says more than an old vault link does.
  const via = batch.utmSource || batch.ref ? null : batch.via === 'own-site' ? 'own-site' : ctx.app || batch.via || null;
  const from = batch.utmSource || batch.ref || via ? {} : batch.from; // only for a visit with no source of its own
  for (const k of ['source', 'campaign', 'ref', 'via']) if (from[k] === undefined) from[k] = null;
  // A session keeps its first source and context. Later batches only refresh last_seen and interaction.
  await q(
    `INSERT INTO analytics_sessions
       (id, env, landing_path, referrer_host, utm_source, utm_campaign, device, country, region, city, bot_signal, interacted, visit_days, prev_visit_day, via,
        from_source, from_campaign, from_ref, from_via, been_here, datacenter)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14::date, $15, $16, $17, $18, $19, $20, $21)
     ON CONFLICT (id) DO UPDATE SET
       last_seen_at = now(),
       interacted = analytics_sessions.interacted OR EXCLUDED.interacted`,
    [batch.sid, ctx.env, landing ? landing.path : null, batch.ref, batch.utmSource, batch.utmCampaign,
     ctx.device, ctx.country, ctx.region, ctx.city, ctx.bot || (batch.automated ? 'automated browser' : null), batch.interacted, batch.note.days, batch.note.prev, via,
     from.source, from.campaign, from.ref, from.via, batch.beenHere, ctx.datacenter]
  );

  for (const e of batch.events) {
    // New event: insert once. Repeated page event from the same session: keep the larger active time
    // and scroll, but active time can never exceed the time since it was first recorded (+30 s).
    // Repeated clicks, or an ID reused by another session or kind, change nothing.
    await q(
      `INSERT INTO analytics_events (id, session_id, env, kind, path, label, target, active_ms, scroll_pct)
       VALUES ($1, $2, $3, $4, $5, $6, $7, LEAST($8::integer, $10::integer), $9)
       ON CONFLICT (id) DO UPDATE SET
         active_ms = GREATEST(analytics_events.active_ms, LEAST($8::integer,
           (EXTRACT(EPOCH FROM (now() - analytics_events.created_at)) * 1000)::integer + $10::integer)),
         scroll_pct = GREATEST(analytics_events.scroll_pct, EXCLUDED.scroll_pct),
         updated_at = now()
       WHERE analytics_events.session_id = EXCLUDED.session_id
         AND analytics_events.kind = 'page' AND EXCLUDED.kind = 'page'`,
      [e.id, batch.sid, ctx.env, e.kind, e.path, e.label, e.target, e.activeMs, e.scroll, INITIAL_ACTIVE_ALLOWANCE_MS]
    );
  }
}

function send(res, code, payload) {
  res.setHeader('Cache-Control', 'no-store');
  if (payload === undefined) { res.statusCode = code; return res.end(); }
  res.setHeader('Content-Type', 'application/json');
  res.statusCode = code;
  return res.end(JSON.stringify(payload));
}

module.exports = {
  allowedHost, cleanPath, aiTool, recordLookup, AI_LOOKUPS, sourceOf,
  RETENTION_DAYS, MAX_BODY_BYTES,
  getRunner, setQueryRunner, ensureSchema, maybePrune,
  sameOrigin, optedOut, clientIp, tooMany,
  parseBatch, cleanPath, cleanHost, context, botSignal, deviceGroup, browserLabel, checkKey, readCheck, channelOf, sourceDetail, sourceCode, cleanTag, appOf, letterKey, letterRule, isLetterTag,
  record, send
};
