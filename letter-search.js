/* Newsletter search: how a typed word matches a word in a letter (Dec 21, 2026).
   One copy, used by the Resources page (titles and descriptions) and by api/letters-search.js (the letters' text),
   so both sides match the same way. Holds no letter text.
   - Case, accents, apostrophes and a trailing 's ignored ("Figma's" is "figma").
   - Words of 1–2 letters match whole words only ("ai" never matches "said").
   - Longer words match the start of a word, plurals included ("portfolio" finds "portfolios", "port" finds "portfolio").
   - Small typos (one letter wrong, missing, extra or swapped) for words of 5+ letters, only when the word has no exact match.
   - Small joining words ("the", "and"…) are dropped unless they're all that was typed. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.LetterSearch = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  var STOP = {};
  'a an and are at be but by for from has have i in is it me my of on or so that the this to was we with you your'.split(' ').forEach(function (w) { STOP[w] = 1; });
  var WORD = /[\p{L}\p{N}]+(?:['’][\p{L}]+)*/gu;

  function fold(s) {
    return String(s).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/['’]s$/, '').replace(/['’`]/g, '');
  }
  function stem(w) {
    if (w.length > 4 && /ies$/.test(w)) return w.slice(0, -3) + 'y';
    if (w.length > 4 && /(ss|x|ch|sh)es$/.test(w)) return w.slice(0, -2);
    if (w.length > 3 && /s$/.test(w) && !/ss$/.test(w)) return w.slice(0, -1);
    return w;
  }
  // Every word in a text, with where it sits (start/end in the original text)
  function tokens(text) {
    var out = [], m, t = String(text || '');
    WORD.lastIndex = 0;
    while ((m = WORD.exec(t))) { var f = fold(m[0]); if (f) out.push({ w: f, s: stem(f), start: m.index, end: m.index + m[0].length }); }
    return out;
  }
  // The words to look for: at most 8, no repeats, joining words dropped when there's anything else
  function parse(q) {
    var seen = {}, words = [];
    tokens(String(q || '').slice(0, 100)).forEach(function (t) { if (!seen[t.w]) { seen[t.w] = 1; words.push(t.w); } });
    var kept = words.filter(function (w) { return !STOP[w]; });
    return (kept.length ? kept : words).slice(0, 8);
  }
  function exact(q, t) {
    if (q.length <= 2) return t.w === q;
    return t.w.indexOf(q) === 0 || t.s.indexOf(stem(q)) === 0;
  }
  // Optimal string alignment distance, capped: is a within one edit (swap included) of b?
  function oneEdit(a, b) {
    if (a === b) return true;
    var la = a.length, lb = b.length;
    if (Math.abs(la - lb) > 1) return false;
    var d = [], i, j;
    for (i = 0; i <= la; i++) { d[i] = [i]; }
    for (j = 0; j <= lb; j++) d[0][j] = j;
    for (i = 1; i <= la; i++) for (j = 1; j <= lb; j++) {
      var c = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
    return d[la][lb] <= 1;
  }
  function fuzzy(q, t) {
    if (q.length < 5) return false;
    return oneEdit(q, t.w) || (t.w.length > q.length && oneEdit(q, t.w.slice(0, q.length)));
  }
  function matcher(q, typos) { return function (t) { return exact(q, t) || (typos && fuzzy(q, t)); }; }
  // Where the words sit in a text, for highlighting: [[start, end], …]
  function ranges(toks, words, typos) {
    var ms = words.map(function (w, i) { return matcher(w, typos && typos[i]); });
    return toks.filter(function (t) { return ms.some(function (m) { return m(t); }); }).map(function (t) { return [t.start, t.end]; });
  }
  return { fold: fold, stem: stem, tokens: tokens, parse: parse, matcher: matcher, ranges: ranges, oneEdit: oneEdit };
});
