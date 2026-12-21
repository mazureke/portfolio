// GET /api/letters-search?q=figma[&full=1]
// Searches inside the newsletter letters (text read from Kit, see _letters.js) for the newsletters area on /resources.
//   200 { words, typos, shown, letters: [{ slug, has, hits, snippet? }] }
//   503 { error: 'unavailable' }   Kit couldn't be read: the page falls back to titles and descriptions
//
// Snippets (a sentence from inside the letter) need the real lock, which doesn't exist yet (build step 4):
// until then this server can't tell an unlocked browser from anyone else, so snippets are only sent on
// staging previews and locally, never on dandydesign.ca (VERCEL_ENV "production"). Her call, Dec 21, 2026.
// The words searched are not stored or logged.

const L = require('./_letters');

module.exports = async (req, res) => {
  if (req.method !== 'GET') { res.setHeader('Cache-Control', 'no-store'); return res.status(405).json({ error: 'method' }); }
  const q = String((req.query && req.query.q) || '').slice(0, 100);
  const snippets = req.query && req.query.full === '1' && process.env.VERCEL_ENV !== 'production';
  try {
    const out = L.search(await L.load(), q, { snippets });
    // Without snippets every visitor gets the same answer, so Vercel can keep it for an hour
    res.setHeader('Cache-Control', snippets ? 'private, no-store' : 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400');
    res.setHeader('X-Robots-Tag', 'noindex');
    return res.status(200).json(out);
  } catch (e) {
    console.error('letters-search: ' + (e && e.message));
    res.setHeader('Cache-Control', 'no-store');
    return res.status(503).json({ error: 'unavailable' });
  }
};
