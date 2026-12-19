// GET /go/<name>  (vercel.json routes it here as /api/go?name=<name>)
// A clean short link for LinkedIn posts and her profile. It adds utm_source and utm_campaign behind the
// scenes, so backstage credits the visit even when LinkedIn's apps hide where it came from.
// Links live in api/_go-links.json. Only same-site pages; an unknown name goes home. Records nothing itself.
const LINKS = require('./_go-links.json');
const NAME_RE = /^[a-z0-9][a-z0-9-]{0,59}$/;

module.exports = (req, res) => {
  const name = String(new URL(req.url, 'http://x').searchParams.get('name') || '').toLowerCase();
  const link = NAME_RE.test(name) && name !== '_about' ? LINKS[name] : null;
  let to = '/';
  if (link && typeof link.to === 'string' && /^\/(?!\/)/.test(link.to)) {
    const u = new URL(link.to, 'https://dandydesign.ca');
    u.searchParams.set('utm_source', link.source || 'linkedin');
    u.searchParams.set('utm_campaign', name);
    to = u.pathname + u.search + u.hash;
  }
  res.statusCode = 302;
  res.setHeader('Location', to);
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.setHeader('X-Robots-Tag', 'noindex');
  return res.end();
};
