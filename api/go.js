// GET /go/<name>  (vercel.json routes it here as /api/go?name=<name>)
// A clean short link for LinkedIn posts and her profile. It adds utm_source and utm_campaign behind the
// scenes, so backstage credits the visit even when LinkedIn's apps hide where it came from.
// Links live in api/_go-links.json. Only same-site pages; an unknown name goes home. Records nothing itself.
//
// Link previews (Dec 20, 2026): when you save a link in LinkedIn (a Featured card, a post), LinkedIn's
// crawler follows the redirect and keeps the final page's canonical address, not the /go link, so the tag
// was lost. Preview crawlers now get a small page whose canonical and og:url are the /go link itself;
// people still get the redirect.
const LINKS = require('./_go-links.json');
const NAME_RE = /^[a-z0-9][a-z0-9-]{0,59}$/;
const PREVIEW_BOT = /LinkedInBot|facebookexternalhit|Facebot|Twitterbot|Slackbot|Discordbot|WhatsApp|TelegramBot|Applebot|Embedly|redditbot|Pinterest|SkypeUriPreview|Iframely/i;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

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
  res.setHeader('X-Robots-Tag', 'noindex');
  // Never cache at Vercel's edge: crawlers and people get different answers from the same address,
  // and a cached crawler page was served to people (found Dec 20, 2026).
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vary', 'User-Agent');
  const ua = String((req.headers && req.headers['user-agent']) || '');
  if (link && PREVIEW_BOT.test(ua)) {
    const self = 'https://dandydesign.ca/go/' + name;
    const title = link.title || 'Emilie Mazurek';
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.end('<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">' +
      '<title>' + esc(title) + '</title>' +
      '<link rel="canonical" href="' + esc(self) + '">' +
      '<meta property="og:url" content="' + esc(self) + '">' +
      '<meta property="og:type" content="website">' +
      '<meta property="og:title" content="' + esc(title) + '">' +
      '<meta property="og:site_name" content="dandydesign.ca">' +
      '<meta http-equiv="refresh" content="0; url=' + esc(to) + '">' +
      '</head><body><a href="' + esc(to) + '">' + esc(title) + '</a></body></html>');
  }
  res.statusCode = 302;
  res.setHeader('Location', to);
  return res.end();
};
