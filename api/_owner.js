// Owner sign-in for the analytics dashboard (/analytics).
// "Sign in with Google" (Google Identity Services) gives the browser a signed ID token. The server checks
// Google's signature and that the account is exactly howdy@dandydesign.ca, then starts a 30-day session:
// a random token in a Secure, HttpOnly, SameSite=Strict cookie, stored only as a SHA-256 hash.
// No client secret is used or needed. The Client ID below is public by design.

const crypto = require('crypto');
const { browserLabel } = require('./_analytics');

const GOOGLE_CLIENT_ID = '306880726640-lrgsgak35lir4jsuqb5395j44rft19cp.apps.googleusercontent.com';
const OWNER_EMAIL = 'howdy@dandydesign.ca';
const COOKIE = 'em_owner';
const SESSION_DAYS = 30;
const CERTS_URL = 'https://www.googleapis.com/oauth2/v3/certs';

let certCache = { keys: null, until: 0 };
let fetchCerts = async () => {
  const res = await fetch(CERTS_URL, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new Error('google certs ' + res.status);
  const age = /max-age=(\d+)/.exec(res.headers.get('cache-control') || '');
  return { keys: (await res.json()).keys || [], maxAge: age ? Number(age[1]) : 3600 };
};

async function googleKey(kid) {
  if (!certCache.keys || Date.now() > certCache.until || !certCache.keys.find(k => k.kid === kid)) {
    const { keys, maxAge } = await fetchCerts();
    certCache = { keys, until: Date.now() + Math.min(maxAge, 86400) * 1000 };
  }
  const jwk = certCache.keys.find(k => k.kid === kid);
  return jwk ? crypto.createPublicKey({ key: jwk, format: 'jwk' }) : null;
}

function b64json(part) {
  return JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
}

// Returns the verified claims, or null with a reason.
async function verifyGoogleToken(token) {
  if (typeof token !== 'string' || token.length > 4096) return { error: 'token' };
  const parts = token.split('.');
  if (parts.length !== 3) return { error: 'token' };
  let header, claims;
  try { header = b64json(parts[0]); claims = b64json(parts[1]); } catch (e) { return { error: 'token' }; }
  if (header.alg !== 'RS256' || !header.kid) return { error: 'alg' };
  const key = await googleKey(header.kid);
  if (!key) return { error: 'key' };
  const ok = crypto.verify('RSA-SHA256', Buffer.from(parts[0] + '.' + parts[1]), key, Buffer.from(parts[2], 'base64url'));
  if (!ok) return { error: 'signature' };
  const now = Math.floor(Date.now() / 1000);
  if (claims.iss !== 'accounts.google.com' && claims.iss !== 'https://accounts.google.com') return { error: 'issuer' };
  if (claims.aud !== GOOGLE_CLIENT_ID) return { error: 'audience' };
  if (typeof claims.exp !== 'number' || claims.exp < now - 30) return { error: 'expired' };
  if (typeof claims.iat === 'number' && claims.iat > now + 300) return { error: 'issued in future' };
  if (claims.email_verified !== true || String(claims.email || '').toLowerCase() !== OWNER_EMAIL) return { error: 'not owner' };
  return { claims };
}

function hash(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function readCookie(req, name) {
  const raw = String(req.headers.cookie || '');
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}

function cookieHeader(value, maxAgeSeconds) {
  return `${COOKIE}=${value}; Path=/; Max-Age=${maxAgeSeconds}; HttpOnly; Secure; SameSite=Strict`;
}

// "Skip me": a plain cookie for the whole of dandydesign.ca, so track.js and the collector
// ignore Emilie's own visits in any browser where she has opened backstage. Only she ever gets it.
// Not HttpOnly, because track.js reads it. Refreshed each time the dashboard loads.
const SKIP = 'em_skip';
function skipCookie(req) {
  const host = String(req.headers.host || '').split(':')[0].toLowerCase();
  const domain = /(^|\.)dandydesign\.ca$/.test(host) ? '; Domain=dandydesign.ca' : '';
  return `${SKIP}=1; Path=/; Max-Age=${365 * 86400}${domain}; Secure; SameSite=Lax`;
}

async function startSession(q, req, res) {
  const token = crypto.randomBytes(32).toString('base64url');
  await q(`INSERT INTO analytics_owner_sessions (token_hash, expires_at, browser, last_seen_at, env)
             VALUES ($1, now() + ($2 || ' days')::interval, $3, now(), $4)`,
    [hash(token), String(SESSION_DAYS), browserLabel(req.headers['user-agent']), siteEnv()]);
  res.setHeader('Set-Cookie', [cookieHeader(token, SESSION_DAYS * 86400), skipCookie(req)]);
}

async function isOwner(q, req) {
  const token = readCookie(req, COOKIE);
  if (!token || !/^[A-Za-z0-9_-]{40,64}$/.test(token)) return false;
  const rows = await q(`SELECT 1 FROM analytics_owner_sessions WHERE token_hash = $1 AND expires_at > now()`, [hash(token)]);
  return rows.length > 0;
}

// Each dashboard load: note which browser this sign-in is (sign-ins from before v3 get named here),
// then list every signed-in browser, i.e. every browser where her visits are skipped.
// Staging and the live site share this database, but each sets its own skip cookie: list only this site's.
function siteEnv() { return process.env.VERCEL_ENV || 'development'; }

async function skippedBrowsers(q, req) {
  const token = readCookie(req, COOKIE);
  const mine = token ? hash(token) : '';
  if (mine) await q(`UPDATE analytics_owner_sessions SET browser = coalesce($2, browser), env = coalesce(env, $3), last_seen_at = now()
                     WHERE token_hash = $1`, [mine, browserLabel(req.headers['user-agent']), siteEnv()]);
  // Sign-ins from before the site was recorded show until they're opened on this site again.
  const rows = await q(`SELECT token_hash, browser,
      to_char(created_at AT TIME ZONE 'America/Edmonton', 'Mon FMDD') AS since
    FROM analytics_owner_sessions WHERE expires_at > now() AND (env = $2 OR env IS NULL)
    ORDER BY (token_hash = $1) DESC, created_at`, [mine, siteEnv()]);
  return rows.map(r => ({ browser: r.browser || null, since: r.since, current: r.token_hash === mine }));
}

async function endSession(q, req, res) {
  const token = readCookie(req, COOKIE);
  if (token) await q(`DELETE FROM analytics_owner_sessions WHERE token_hash = $1`, [hash(token)]);
  res.setHeader('Set-Cookie', cookieHeader('', 0));
}

module.exports = {
  GOOGLE_CLIENT_ID, OWNER_EMAIL, SKIP,
  verifyGoogleToken, startSession, skipCookie, readCookie, skippedBrowsers, isOwner, endSession,
  _setFetchCerts(fn) { fetchCerts = fn; certCache = { keys: null, until: 0 }; }
};
