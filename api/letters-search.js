// GET /api/letters-search?q=figma[&full=1]
// Searches inside the newsletter letters (text read from Kit, see _letters.js) for the newsletters area on /resources.
//   200 { words, typos, shown, letters: [{ slug, has, hits, snippet? }] }
//   503 { error: 'unavailable' }   Kit couldn't be read: the page falls back to titles and descriptions
//
// Snippets (a sentence from inside the letter) only go to browsers with a reader pass (api/_pass.js, the real
// lock, Dec 22, 2026). Everyone else gets which letters mention the words, never their text. Her call, Dec 21.
// The words searched are not stored or logged.

const L = require('./_letters');
const P = require('./_pass');

module.exports = async (req, res) => {
  if (req.method !== 'GET') { res.setHeader('Cache-Control', 'no-store'); return res.status(405).json({ error: 'method' }); }
  const q = String((req.query && req.query.q) || '').slice(0, 100);
  const asked = req.query && req.query.full === '1';
  const snippets = asked && P.valid(req);
  try {
    const out = L.search(await L.load(), q, { snippets });
    // Without full=1 every visitor gets the same answer, so Vercel can keep it for an hour. With full=1 the answer
    // depends on the visitor's pass, so it's never cached.
    res.setHeader('Cache-Control', asked ? 'private, no-store' : 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400');
    res.setHeader('X-Robots-Tag', 'noindex');
    return res.status(200).json(out);
  } catch (e) {
    console.error('letters-search: ' + (e && e.message));
    res.setHeader('Cache-Control', 'no-store');
    return res.status(503).json({ error: 'unavailable' });
  }
};
