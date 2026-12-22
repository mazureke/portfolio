// Shared helpers for the Vault unlock functions (api/vault-check.js, api/vault-status.js).
// Files starting with "_" are not deployed as their own endpoints.
// Needs two Vercel environment variables (Production + Preview, type Secret):
//   KIT_API_KEY           Kit V4 API key (Kit > Settings > Developer)
//   TURNSTILE_SECRET_KEY  Cloudflare Turnstile secret for the "dandydesign vault" widget (Invisible)

const crypto = require('crypto');
const dns = require('dns').promises;

const RESEND_FORM_ID = '10371010'; // "Resend confirm", a copy of the Newsletter form made Dec 22, 2026. Kit sends one confirm email per form, so adding someone here sends them a fresh one (once per person). Keep its confirmation email on.
const KIT_FORM_ID = '6071877'; // the "Newsletter" form: double opt-in, confirm redirect opens the Vault
const SENDER = 'howdy@dandydesign.ca';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const POLL_MINUTES = 10;

function cleanEmail(value) {
  const email = String(value || '').trim().toLowerCase();
  return email.length <= 254 && EMAIL_RE.test(email) ? email : null;
}

function clientIp(req) {
  return String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
}

// Best-effort limit per visitor. Memory lives per function instance, so it's a speed bump;
// Turnstile and Kit's double opt-in do the heavy lifting.
const hits = new Map();
function tooMany(key, max, windowMs) {
  const now = Date.now();
  const list = (hits.get(key) || []).filter(t => now - t < windowMs);
  list.push(now);
  hits.set(key, list);
  if (hits.size > 5000) hits.clear();
  return list.length > max;
}

async function verifyTurnstile(token, ip) {
  if (!token || !process.env.TURNSTILE_SECRET_KEY) return false;
  try {
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: new URLSearchParams({ secret: process.env.TURNSTILE_SECRET_KEY, response: token, remoteip: ip }),
      signal: AbortSignal.timeout(5000)
    });
    const data = await res.json();
    return data.success === true;
  } catch (e) {
    return false;
  }
}

// Returns 'active' | 'inactive' | 'cancelled' | 'bounced' | 'complained' | 'none', or throws {rateLimited} / Error.
async function kitState(email) {
  const url = 'https://api.kit.com/v4/subscribers?status=all&email_address=' + encodeURIComponent(email);
  const res = await fetch(url, {
    headers: { 'X-Kit-Api-Key': process.env.KIT_API_KEY || '', Accept: 'application/json' },
    signal: AbortSignal.timeout(5000)
  });
  if (res.status === 429) { const err = new Error('kit rate limited'); err.rateLimited = true; throw err; }
  if (!res.ok) throw new Error('kit lookup failed: ' + res.status);
  const data = await res.json();
  const sub = (data.subscribers || []).find(s => String(s.email_address).toLowerCase() === email);
  return sub ? sub.state : 'none';
}

// Signs up with Kit's API: create the subscriber as unconfirmed ("inactive"), then add them to the
// double opt-in "Newsletter" form. Kit then sends its confirm email, and the confirm button redirects
// to /resources?key=… (opens the Vault). Kit's own guidance for API signups that must confirm first.
async function kitPost(path, body) {
  const res = await fetch('https://api.kit.com/v4' + path, {
    method: 'POST',
    headers: { 'X-Kit-Api-Key': process.env.KIT_API_KEY || '', 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(6000)
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error('kit ' + path + ' ' + res.status + ' ' + text.slice(0, 200));
  }
  return res.json().catch(() => ({}));
}
async function subscribeViaForm(email) {
  await kitPost('/subscribers', { email_address: email, state: 'inactive' });
  await kitPost('/forms/' + KIT_FORM_ID + '/subscribers', { email_address: email });
}

// A fresh confirm email for someone who signed up but never confirmed. 'sent', or 'used' when they've had their one:
// Kit answers a repeat with the date they were first added and sends nothing.
async function resendConfirm(email) {
  const data = await kitPost('/forms/' + RESEND_FORM_ID + '/subscribers', { email_address: email });
  const added = Date.parse(data && data.subscriber && data.subscriber.added_at);
  return added && Date.now() - added > 60000 ? 'used' : 'sent';
}

// The rest of a letter, sent with the "open" answer to a letter page (Dec 22, 2026, Emilie: someone who blocks cookies
// shouldn't hit a dead end). Only ever called after Kit or the bot check said yes. null if it isn't a letter page.
async function letterHtml(slug) {
  if (!/^[a-z0-9-]{1,120}$/.test(String(slug || ''))) return null;
  try {
    const l = await require('./_letters').letter(slug);
    return l ? require('./_letterbody').render(l.blocks) : null;
  } catch (e) { return null; }
}

// "open Gmail" etc. Only for providers we can recognise; everything else gets no button.
// authuser must be the Google account itself. Gmail ignores "+tags", so howdy+vault@x.com is
// delivered to the howdy@x.com account; drop the tag or Gmail falls back to the first signed-in account.
const accountOf = email => email.replace(/\+[^@]*@/, '@');
const GMAIL = email => ({
  name: 'Gmail',
  // Same shape as the link Emilie tested on Dec 15 (opened the right account, already searching).
  url: 'https://mail.google.com/mail/u/?authuser=' + encodeURIComponent(accountOf(email)).replace('%40', '@') +
    '#search/from%3A' + encodeURIComponent(SENDER) + '+subject%3Aconfirm'
});
const OUTLOOK_PERSONAL = { name: 'Outlook', url: 'https://outlook.live.com/mail/0/' };
const OUTLOOK_WORK = { name: 'Outlook', url: 'https://outlook.office.com/mail/' };
const YAHOO = { name: 'Yahoo Mail', url: 'https://mail.yahoo.com/' };
const PROTON = { name: 'Proton Mail', url: 'https://mail.proton.me/' };
const ICLOUD = { name: 'iCloud Mail', url: 'https://www.icloud.com/mail/' };

async function mailProvider(email) {
  const domain = email.split('@')[1];
  if (['gmail.com', 'googlemail.com'].includes(domain)) return GMAIL(email);
  if (/^(outlook|hotmail|live|msn)\.[a-z.]+$/.test(domain)) return OUTLOOK_PERSONAL;
  if (/^(yahoo|ymail|rocketmail)\.[a-z.]+$/.test(domain)) return YAHOO;
  if (['proton.me', 'protonmail.com', 'pm.me'].includes(domain)) return PROTON;
  if (['icloud.com', 'me.com', 'mac.com'].includes(domain)) return ICLOUD;
  try {
    // Custom domains: the public mail (MX) record says who handles their mail.
    const records = await Promise.race([
      dns.resolveMx(domain),
      new Promise((_, reject) => setTimeout(() => reject(new Error('mx timeout')), 1500))
    ]);
    const hosts = records.map(r => r.exchange.toLowerCase()).join(' ');
    if (/google\.com|googlemail\.com/.test(hosts)) return GMAIL(email);
    if (/outlook\.com/.test(hosts)) return OUTLOOK_WORK;
    if (/protonmail\.ch/.test(hosts)) return PROTON;
    if (/icloud\.com/.test(hosts)) return ICLOUD;
    if (/yahoodns\.net/.test(hosts)) return YAHOO;
  } catch (e) { /* no button */ }
  return null;
}

// A short-lived pass that lets the popup ask "have they confirmed yet?" for this one email only.
function signingKey() {
  return crypto.createHash('sha256').update('vault-poll:' + (process.env.KIT_API_KEY || '')).digest();
}
function makePollToken(email) {
  const body = Buffer.from(JSON.stringify({ e: email, x: Date.now() + POLL_MINUTES * 60000 })).toString('base64url');
  const sig = crypto.createHmac('sha256', signingKey()).update(body).digest('base64url');
  return body + '.' + sig;
}
function readPollToken(token) {
  const [body, sig] = String(token || '').split('.');
  if (!body || !sig) return null;
  const expected = crypto.createHmac('sha256', signingKey()).update(body).digest('base64url');
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const data = JSON.parse(Buffer.from(body, 'base64url').toString());
    return data.x > Date.now() ? data.e : null;
  } catch (e) {
    return null;
  }
}

function send(res, code, payload) {
  res.setHeader('Cache-Control', 'no-store');
  res.status(code).json(payload);
}

module.exports = {
  cleanEmail, clientIp, tooMany, verifyTurnstile, kitState, subscribeViaForm, resendConfirm, letterHtml,
  mailProvider, makePollToken, readPollToken, send
};
