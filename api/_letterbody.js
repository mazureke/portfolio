// Newsletter letter pages (Dec 22, 2026): Kit's email HTML → numbered blocks → the letter as a web page.
//
// The numbering must match the step 3 review exactly (Emilie decided every cut and fix by block number), so this
// splits the email the same way: a new block at every p, h1–h6, li, blockquote, td, div, tr and table, plus one
// block for each <hr> and each real image. Each block keeps its words as "segments" (bold, italic, link, line
// break) so a fix can change the words and the page can still show the formatting.
//
// The letters' text never goes in this repo (it is public on GitHub): it comes from Kit at request time, and the
// record of cuts and fixes is stored encrypted (api/_letter-edits.js).

// Python's str.isspace() set (the review used Python): JS \s differs (it includes \ufeff, misses \x1c–\x1f, \x85).
const WS = '\\t\\n\\x0b\\x0c\\r\\x1c-\\x1f \\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000';
const WS_ONE = new RegExp('[' + WS + ']');
const ZW = /[\u200b-\u200d\u2060\ufeff\u00ad\u034f]/;
const BLOCK = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'li', 'blockquote', 'td', 'div', 'tr', 'table']);
const VOID = new Set(['br', 'hr', 'img', 'meta', 'link', 'input', 'col', 'area', 'base', 'wbr', 'source']);

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“',
  mdash: '—', ndash: '–', hellip: '…', copy: '©', reg: '®', trade: '™', bull: '•', middot: '·', laquo: '«', raquo: '»',
  eacute: 'é', egrave: 'è', agrave: 'à', ccedil: 'ç', times: '×', deg: '°', zwnj: '\u200c', zwj: '\u200d', shy: '\u00ad' };
function decode(s) {
  return String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (m, e) => {
    if (e[0] === '#') { const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); try { return String.fromCodePoint(n); } catch (x) { return '\ufffd'; } }
    const v = ENT[e.toLowerCase()];
    return v !== undefined ? v : m;
  });
}

function attrs(src) {
  const a = {};
  src.replace(/([^\s=\/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g, (m, k, d, s, u) => { a[k.toLowerCase()] = decode(d != null ? d : s != null ? s : u != null ? u : ''); return m; });
  return a;
}

// ── Split ──
function blocks(content) {
  let h = String(content || '').replace(/<!--[\s\S]*?-->/g, ' ');
  h = h.replace(/\{%\s*poll[\s\S]*?\{%\s*endpoll\s*%\}/g, ' [POLL] ');
  const out = [];
  let segs = [], kind = 'P', links = [], bold = 0, ital = 0, inA = null, skip = 0, lists = [], boldText = [];
  let stop = false;
  function flush() {
    // characters with the segment they came from, so whitespace can collapse the way Python's re.sub did
    const chars = [];
    segs.forEach((s, i) => { for (const c of s.s) chars.push([c, i]); });
    const coll = [];
    for (let k = 0; k < chars.length; k++) {
      if (WS_ONE.test(chars[k][0])) {
        let j = k; while (j + 1 < chars.length && WS_ONE.test(chars[j + 1][0])) j++;
        coll.push([' ', chars[k][1]]); k = j;
      } else coll.push(chars[k]);
    }
    let trimmed = coll.filter(c => !ZW.test(c[0]));
    // strip() twice, like the Python: once before and once after the zero-width characters go
    while (trimmed.length && WS_ONE.test(trimmed[0][0])) trimmed.shift();
    while (trimmed.length && WS_ONE.test(trimmed[trimmed.length - 1][0])) trimmed.pop();
    // Python: strip, then drop zero-width, then strip again. Stripping first could keep a leading space that a
    // zero-width character hid; the second strip above removes it, so the result is the same.
    const t = trimmed.map(c => c[0]).join('');
    if (t) {
      let k = kind;
      const bt = boldText.join('').replace(new RegExp('[' + WS + ']+', 'g'), ' ').replace(new RegExp('^[' + WS + ']+|[' + WS + ']+$', 'g'), '');
      if (k === 'P' && bt && bt === t && t.length < 90) k = 'H';
      // rebuild segments from the kept characters
      const ns = [];
      trimmed.forEach(([c, i]) => {
        const last = ns[ns.length - 1];
        if (last && last.i === i) last.s += c; else ns.push(Object.assign({}, segs[i], { s: c, i }));
      });
      out.push({ kind: k, text: t, links: Array.from(new Set(links)).sort(), segs: ns.map(({ i, ...s }) => s), list: lists[lists.length - 1] || null });
    }
    segs = []; kind = 'P'; links = []; boldText = [];
  }
  function push(s, extra) {
    segs.push(Object.assign({ s, b: bold > 0, i: ital > 0, a: inA }, extra || {}));
    if (bold) boldText.push(s);
  }
  const re = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:[^>"']|"[^"]*"|'[^']*')*)>|([^<]+)|</g;
  let m;
  while (!stop && (m = re.exec(h))) {
    if (m[4] != null || m[0] === '<') {
      if (skip) continue;
      const data = decode(m[4] != null ? m[4] : '<');
      const ai = data.search(/\{\{\s*address/);
      if (ai >= 0) { stop = true; break; }
      push(data);
      continue;
    }
    const end = m[1] === '/', tag = m[2].toLowerCase(), rest = m[3] || '';
    const self = /\/\s*$/.test(rest);
    if (!end) {
      if (tag === 'style' || tag === 'script') {
        // raw text: jump past the closing tag
        const close = h.toLowerCase().indexOf('</' + tag, re.lastIndex);
        re.lastIndex = close < 0 ? h.length : close;
        continue;
      }
      const a = attrs(rest.replace(/\/\s*$/, ''));
      if (BLOCK.has(tag)) flush();
      if (tag === 'ol' || tag === 'ul') lists.push(tag);
      if (/^h[1-4]$/.test(tag)) kind = 'H';
      if (tag === 'li') kind = 'LI';
      if (tag === 'blockquote') kind = 'Q';
      if (tag === 'strong' || tag === 'b') bold++;
      if (tag === 'em' || tag === 'i') ital++;
      if (tag === 'br') push(' / ', { br: true });
      if (tag === 'hr') { flush(); out.push({ kind: 'HR', text: '———', links: [], segs: [] }); }
      if (tag === 'img') {
        const alt = (a.alt || '').trim(), w = a.width || '', src = a.src || '';
        if (!/spacer|pixel|open\./.test(src) && w !== '1' && w !== '0') {
          flush();
          out.push({ kind: 'IMG', text: alt || '(no alt)', links: [], segs: [], src, alt, href: inA, w: parseInt(w, 10) || null });
        }
      }
      if (tag === 'a') {
        const href = a.href || '';
        links.push(href.slice(0, 120)); inA = href;
        const cls = (a.class || '') + (a.style || '');
        if (/button|btn/.test(cls)) kind = 'BTN';
      }
      if (self || VOID.has(tag)) endTag(tag);
    } else endTag(tag);
  }
  function endTag(tag) {
    if (tag === 'strong' || tag === 'b') bold = Math.max(0, bold - 1);
    if (tag === 'em' || tag === 'i') ital = Math.max(0, ital - 1);
    if (tag === 'a') inA = null;
    if (BLOCK.has(tag)) flush();
    if ((tag === 'ol' || tag === 'ul') && lists.length) lists.pop();
  }
  flush();
  // tables repeat text: drop a block that says exactly what the one before it said
  const ded = [];
  out.forEach(b => { if (ded.length && ded[ded.length - 1].text === b.text) return; ded.push(b); });
  ded.forEach((b, i) => { b.n = i + 1; });
  return ded;
}

// ── Apply her edits ──
// cut: [[first, last], …]; fix: [[block, old, new], …]; unlink: [[block, hrefStart], …]; relink: [[block, hrefStart, newHref], …]
const FOOT = new Set(['linkedin', 'youtube', 'external-link', 'github', 'medium', 'Logo']);
function applyFix(b, oldT, newT) {
  const chars = [];
  b.segs.forEach((s, i) => { for (const c of s.s) chars.push([c, i]); });
  const text = chars.map(c => c[0]).join('');
  const at = text.indexOf(oldT);
  if (at < 0) return false;
  const len = Array.from(oldT).length, start = Array.from(text.slice(0, at)).length;
  const segAt = chars[start] ? chars[start][1] : (chars[start - 1] || [0, 0])[1];
  chars.splice(start, len, ...Array.from(newT).map(c => [c, segAt]));
  const ns = [];
  chars.forEach(([c, i]) => { const l = ns[ns.length - 1]; if (l && l.i === i) l.s += c; else ns.push(Object.assign({}, b.segs[i], { s: c, i })); });
  b.segs = ns.map(({ i, ...s }) => s);
  b.text = b.segs.map(s => s.s).join('');
  return true;
}
function edit(list, ed) {
  ed = ed || {};
  const cut = ed.cut || [], byN = new Map(list.map(b => [b.n, b])), missed = [];
  (ed.fix || []).forEach(([n, o, w]) => { const b = byN.get(n); if (!b || !applyFix(b, o, w)) missed.push(n); });
  (ed.unlink || []).forEach(([n, u]) => { const b = byN.get(n); if (!b) return; b.segs.forEach(s => { if (s.a && s.a.startsWith(u)) s.a = null; }); if (b.href && b.href.startsWith(u)) b.href = null; });
  (ed.relink || []).forEach(([n, u, to]) => { const b = byN.get(n); if (!b) return; b.segs.forEach(s => { if (s.a && s.a.startsWith(u)) s.a = to; }); if (b.href && b.href.startsWith(u)) b.href = to; });
  const kept = list.filter(b => {
    if (cut.some(([a, z]) => b.n >= a && b.n <= z)) return false;
    if (b.kind === 'IMG' && FOOT.has(b.text.split(' ')[0])) return false;
    if (b.text.trim() === '[POLL]') return false;
    return true;
  });
  // dividers: none at the start or end, never two in a row
  const out = [];
  kept.forEach(b => { if (b.kind === 'HR' && (!out.length || out[out.length - 1].kind === 'HR')) return; out.push(b); });
  while (out.length && out[out.length - 1].kind === 'HR') out.pop();
  return { blocks: out, missed };
}

// ── Render ──
function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function safeHref(u) { return /^(https?:|mailto:|\/)/i.test(u || '') ? u : null; }
function inline(segs) {
  let html = '', curA = null, open = false;
  segs.forEach(s => {
    const href = safeHref(s.a);
    if (href !== curA) { if (open) html += '</a>'; open = false; curA = href; if (href) { html += linkOpen(href); open = true; } }
    if (s.br) { html += '<br>'; return; }
    let t = esc(s.s);
    if (s.i) t = '<em>' + t + '</em>';
    if (s.b) t = '<strong>' + t + '</strong>';
    html += t;
  });
  if (open) html += '</a>';
  return html.replace(/<\/strong><strong>/g, '').replace(/<\/em><em>/g, '');
}
function linkOpen(href) {
  const own = /^\/|^https?:\/\/(www\.)?dandydesign\.ca(\/|$)/i.test(href);
  return '<a href="' + esc(href) + '"' + (own ? '' : ' target="_blank" rel="noopener"') + '>';
}
function render(list) {
  let html = '', listTag = null;
  const closeList = () => { if (listTag) { html += '</' + listTag + '>'; listTag = null; } };
  list.forEach(b => {
    if (b.kind === 'LI') {
      const t = b.list === 'ol' ? 'ol' : 'ul';
      if (listTag !== t) { closeList(); html += '<' + t + '>'; listTag = t; }
      html += '<li>' + inline(b.segs) + '</li>';
      return;
    }
    closeList();
    if (b.kind === 'H') html += '<h2>' + inline(b.segs.map(s => Object.assign({}, s, { b: false }))) + '</h2>';
    else if (b.kind === 'Q') html += '<blockquote>' + inline(b.segs) + '</blockquote>';
    else if (b.kind === 'HR') html += '<hr>';
    else if (b.kind === 'BTN') {
      const href = safeHref((b.segs.find(s => s.a) || {}).a);
      const words = esc(b.segs.map(s => s.s).join('').trim());
      html += href ? '<p class="nl-btn-row"><a class="nl-btn" href="' + esc(href) + '"' + (/^\/|dandydesign\.ca/.test(href) ? '' : ' target="_blank" rel="noopener"') + '>' + words + '</a></p>' : '';
    } else if (b.kind === 'IMG') {
      const src = /^https:\/\//.test(b.src || '') ? b.src : null;
      if (!src) return;
      const img = '<img src="' + esc(src) + '" alt="' + esc(b.alt || '') + '" loading="lazy">';
      const href = safeHref(b.href);
      // A linked picture with no alt text still needs a name for screen readers: say where the link goes
      // (only the site's name, nothing invented about the picture).
      let open = href ? linkOpen(href) : '';
      if (href && !b.alt) {
        let host = ''; try { host = new URL(href, 'https://www.dandydesign.ca').hostname.replace(/^www\./, ''); } catch (e) {}
        open = open.replace('<a ', '<a aria-label="' + esc('picture link to ' + (host || 'another page')) + '" ');
      }
      html += '<figure>' + (href ? open + img + '</a>' : img) + '</figure>';
    } else html += '<p>' + inline(b.segs) + '</p>';
  });
  closeList();
  return html;
}

// Words in a block list (for read time and search)
function plain(list) { return list.filter(b => !['IMG', 'HR'].includes(b.kind)).map(b => b.segs.filter(s => !s.br).map(s => s.s).join('').trim()).filter(Boolean).join('\n'); }

// The public teaser: the opening, up to a natural break, never more than a couple of short paragraphs.
// Stops before the first heading, image or button after the greeting, or once ~70 words are in.
function teaser(list) {
  const out = [];
  let words = 0;
  for (const b of list) {
    if (out.length && ['H', 'IMG', 'BTN', 'HR', 'LI'].includes(b.kind)) break;
    if (b.kind !== 'P' && b.kind !== 'Q') { if (!out.length) continue; break; }
    out.push(b);
    words += b.text.split(/\s+/).length;
    if (words >= 70 && out.length >= 2) break;
    if (out.length >= 3) break;
  }
  return out;
}

module.exports = { blocks, edit, render, plain, teaser, decode };
