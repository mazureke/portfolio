// Newsletter letters for search (Dec 21, 2026): read from Kit, cleaned to plain text, searched on the server.
// The letters' text never goes into a page or into this repo (the repo is public on GitHub): it comes from
// Kit's API with KIT_API_KEY (Vercel setting, Emilie's) and lives only in the function's memory, for an hour.
//
// Which letters: the cards on /resources?area=newsletters, by Kit broadcast id (not secret: ids only).
// "Thanks for subscribing" (13989117) is the old welcome email and stays out (her call, Dec 21).

const LS = require('../letter-search.js');
const LB = require('./_letterbody');
const LE = require('./_letter-edits');

// [slug, Kit broadcast id, title as the card shows it, the card's description, sent date]: all public, already on the cards
const LETTERS = [
  ["christmas-is-coming-early", 27677252, "christmas is coming early", "A confession, a 404, and the free resources I promised you", "2026-12-16"],
  ["i-m-going-to-config-except-i-m-not", 23775456, "I'm going to Config... except I'm not", "A story about asking for what you want, getting more than you expected, and still having it fall apart.", "2026-06-10"],
  ["the-design-process-is-dead", 23474852, "the design process is dead (and I think I'm okay with it?)", "I'm going to start sharing the tools that have changed my workflow. Not the hyped ones — the ones I reach for every single day.", "2026-03-30"],
  ["if-accessible-design-gave-a-participation-trophy", 18999082, "if accessible design gave a participation trophy", "Hip-hip hooray..?", "2025-04-08"],
  ["the-slack-message-that-made-my-stomach-drop", 18806296, "the Slack message that made my stomach drop", "The simple (but critical) mistake I made and how you can avoid it.", "2025-03-25"],
  ["the-not-so-glamorous-life-of-a-digital-nomad", 18310832, "the not-so glamorous life of a digital nomad", "As much as I love designing (and I do love my job), there's something I love even more–to travel.", "2025-02-12"],
  ["i-can-t-believe-i-m-still-struggling-with-this", 18150318, "I can't believe I'm still struggling with this.", "If my impostor syndrome could just chill out a bit that'd be 👌🏻", "2025-01-30"],
  ["struggles-of-a-senior-designer", 17241335, "struggles of a senior designer", "My most memorable advice I received as a designer", "2024-11-13"],
  ["it-s-time-for-a-change", 17034428, "it's time for a change", "Are you along for the ride?", "2024-10-29"],
  ["i-make-how-much", 16408921, "I make how much??", "Get paid what you deserve", "2024-09-04"],
  ["are-the-robots-finally-coming-for-our-jobs", 15753041, "are the robots finally coming for our jobs? 🤖", "An honest reflection on Figma AI", "2024-07-02"],
  ["hindsight-is-20-20", 15608153, "hindsight is 20/20", "Exploring the three main topics I wish my bootcamp would have taught me,", "2024-06-19"],
  ["roast-my-portfolio", 15453138, "roast my portfolio 🔥", "Top three things to include in your case study", "2024-06-04"],
  ["the-other-side-of-hiring", 15323736, "🪙 the other side of hiring", "Revealing common mistakes you might not realize you're making.", "2024-05-22"],
  ["the-dark-side-of-linkedin", 15107584, "the dark side of LinkedIn 🌚", "The less talked about negatives when it comes to posting on LinkedIn", "2024-05-09"],
  ["the-reverse-uno", 15035531, "the reverse uno 🔄", "Get recruiters coming to you.", "2024-04-23"],
  ["fyi-i-do-other-things-besides-design-and-you-should-too", 14820743, "FYI: I do other things besides design and you should too", "Recently I was a guest on Guy Segal's new podcast Design Downtime.", "2024-04-02"],
  ["critiquing-my-first-case-study", 14403100, "critiquing my first case study 🫣", "This week I'm putting myself on blast.", "2024-02-27"],
  ["my-top-ten-most-asked-questions", 14291868, "📝 my top ten most-asked questions", "Answering the questions every aspiring designer wants to know.", "2024-02-13"],
  ["let-s-cut-to-the-chase", 14139380, "let's cut to the chase ✂️", "I've been working hard behind the scenes", "2024-01-29"]
];

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“',
  mdash: '—', ndash: '–', hellip: '…', copy: '©', reg: '®', trade: '™', bull: '•', middot: '·' };
function decode(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') { const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); try { return String.fromCodePoint(n); } catch (x) { return ' '; } }
    return ENTITIES[e.toLowerCase()] !== undefined ? ENTITIES[e.toLowerCase()] : m;
  });
}

// Kit's email HTML → the letter's words, one paragraph per line. Drops styles, Outlook comments, polls,
// merge tags ("Hey {{ first name }}") and everything from the footer on ({{ address }}, unsubscribe, privacy text).
function clean(html) {
  let h = String(html || '');
  h = h.replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ');
  const cut = h.search(/\{\{\s*address\s*\}\}/);
  if (cut > 0) h = h.slice(0, cut);
  h = h.replace(/\{%\s*poll[\s\S]*?\{%\s*endpoll\s*%\}/g, ' ').replace(/\{%[\s\S]*?%\}|\{\{[\s\S]*?\}\}/g, ' ');
  h = h.replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr|\/td|\/blockquote|\/table)\b[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' ');
  h = decode(h).replace(/[\u200b-\u200d\u2060\ufeff\u00ad\u034f]/g, '').replace(/\u00a0/g, ' ');
  return h.replace(/[ \t\r\f\v]+/g, ' ').replace(/ *\n\s*/g, '\n').trim();
}

// ── Loading (cached for an hour per warm function) ──
// Kit down or slow (Dec 22, 2026): the last good copy keeps being served and Kit is tried again a minute later.
// Visitors who arrive together share one request, so a busy moment doesn't use up Kit's limit (shared with signups).
let cache = null, inFlight = null;
const TTL = 60 * 60 * 1000, RETRY = 60 * 1000;
let source = async function fromKit() {
  const res = await fetch('https://api.kit.com/v4/broadcasts?status=completed&per_page=100', {
    headers: { 'X-Kit-Api-Key': process.env.KIT_API_KEY || '', Accept: 'application/json' },
    signal: AbortSignal.timeout(8000)
  });
  if (!res.ok) throw new Error('kit ' + res.status);
  const data = await res.json();
  const byId = new Map((data.broadcasts || []).map(b => [b.id, b.content || '']));
  return LETTERS.map(([slug, id]) => ({ slug, html: byId.get(id) || '' }));
};
function setSource(fn, keep) { source = fn; inFlight = null; if (!keep) cache = null; else if (cache) cache.at = 0; } // tests only

// Each letter with Emilie's step 3 cuts and fixes applied (api/_letter-edits.js). Letters she left off the
// site (edits._off) aren't loaded at all. Without the edits, nothing loads: better no letters than letters
// with sponsor blocks and old offers back in.
async function load() {
  if (cache && Date.now() - cache.at < TTL) return cache.letters;
  if (!inFlight) inFlight = fresh().finally(() => { inFlight = null; });
  try { return await inFlight; } catch (e) {
    if (!cache) throw e;
    console.error('letters: Kit unavailable, serving the last good copy: ' + (e && e.message));
    cache.at = Date.now() - TTL + RETRY;
    return cache.letters;
  }
}
async function fresh() {
  const ed = LE.edits();
  if (!ed) throw new Error('letter edits unavailable');
  const off = new Set(ed._off || []);
  const raw = await source();
  const letters = raw.filter(r => !off.has(r.slug)).map(r => {
    const meta = LETTERS.find(l => l[0] === r.slug);
    const { blocks } = LB.edit(LB.blocks(r.html), ed[r.slug] || {});
    const text = LB.plain(blocks);
    return { slug: r.slug, title: meta[2], desc: meta[3], date: meta[4], blocks, text, toks: LS.tokens(text) };
  });
  if (!letters.some(l => l.toks.length)) throw new Error('no letter text');
  cache = { at: Date.now(), letters };
  return letters;
}
async function letter(slug) { return (await load()).find(l => l.slug === slug) || null; }

// ── Snippet: starts at the sentence that holds the first match (or "…" and 8 words before it, if the sentence
//    runs longer than 12 words before it), about 30 words, "…" where it's cut. Marks every match inside. ──
const MAX_BEFORE = 12, LEAD = 8, LENGTH = 30;
function snippet(letter, ms) {
  const toks = letter.toks, text = letter.text;
  const first = toks.findIndex(t => ms.some(m => m(t)));
  if (first < 0) return null;
  let i = first, back = 0, lead = false;
  while (i > 0 && !/[.!?…\n]/.test(text.slice(toks[i - 1].end, toks[i].start))) { i--; back++; if (back > MAX_BEFORE) break; }
  if (back > MAX_BEFORE) { i = first - LEAD; lead = true; }
  const last = Math.min(toks.length - 1, i + LENGTH - 1);
  let out = lead ? '…' : '';
  const marks = [];
  for (let k = i; k <= last; k++) {
    if (k > i) out += text.slice(toks[k - 1].end, toks[k].start).replace(/\s+/g, ' ');
    const start = out.length;
    out += text.slice(toks[k].start, toks[k].end);
    if (ms.some(m => m(toks[k]))) marks.push([start, out.length]);
  }
  const tail = last < toks.length - 1;
  // Keep punctuation that closes the last word ("Figma." / "you?") before the "…"
  const after = text.slice(toks[last].end, tail ? toks[last + 1].start : undefined).match(/^[^\s\p{L}\p{N}]{0,3}/u);
  if (after && after[0] && !/[…]/.test(after[0])) out += after[0].replace(/[\s]+$/, '');
  if (tail) out = out.replace(/[.,;:—–-]+$/, '') + '…';
  return { text: out, marks };
}

// ── Search ──
// Returns, for each letter where at least one word is found: which words it holds, how many mentions in all,
// and (only when asked and allowed) a snippet. The page decides the rest with the titles and descriptions it has.
function search(letters, q, opts) {
  const words = LS.parse(q);
  if (!words.length) return { words: [], typos: [], shown: [], letters: [] };
  // A word gets typo matching only when no letter has it exactly
  const typos = words.map(w => { const m = LS.matcher(w, false); return !letters.some(l => l.toks.some(m)); });
  const ms = words.map((w, i) => LS.matcher(w, typos[i]));
  // What to call a typo'd word on the page: the most common word it matched ("figam" → "figma")
  const shown = words.map((w, i) => {
    if (!typos[i]) return w;
    const n = new Map();
    letters.forEach(l => l.toks.forEach(t => { if (ms[i](t)) n.set(t.w, (n.get(t.w) || 0) + 1); }));
    let best = w, top = 0;
    n.forEach((c, k) => { if (c > top) { top = c; best = k; } });
    return best;
  });
  const found = [];
  letters.forEach(l => {
    const has = ms.map(m => l.toks.some(m));
    if (!has.some(Boolean)) return;
    const hits = l.toks.reduce((n, t) => n + (ms.some(m => m(t)) ? 1 : 0), 0);
    const row = { slug: l.slug, has, hits };
    if (opts && opts.snippets) row.snippet = snippet(l, ms);
    found.push(row);
  });
  return { words, typos, shown, letters: found };
}

module.exports = { LETTERS, clean, load, letter, search, snippet, setSource };
