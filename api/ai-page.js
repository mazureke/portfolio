// AI lookups (Emilie's yes, Dec 24, 2026): how often an AI tool opens a page to answer someone. vercel.json sends only
// those tools here (by the name they give themselves), so no visitor's page ever passes through this file. It counts
// the lookup (which tool, which page, when; nothing about who asked or what) and hands back the same page.
// Training and search crawlers (ClaudeBot, GPTBot…) aren't counted: nobody is waiting for an answer. They still get in.
const a = require('./_analytics');

module.exports = async (req, res) => {
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '');
  if (!/^(GET|HEAD)$/.test(req.method)) { res.setHeader('Allow', 'GET, HEAD'); return a.send(res, 405); }
  if (!a.allowedHost(host)) return a.send(res, 403);
  const url = new URL(req.url, 'https://' + host);
  const live = process.env.VERCEL_ENV === 'production';
  const path = '/' + String(url.searchParams.get('aipath') || '').replace(/^\/+/, '');
  // Staging sits behind a sign-in, so AI tools can't reach it: ?as= stands in for one there.
  const tool = a.aiTool(req.headers['user-agent']) || (!live && a.aiTool(url.searchParams.get('as')));
  if (!/^\/[A-Za-z0-9/_-]*$/.test(path) || /^\/(api|analytics)(\/|$)/i.test(path)) return a.send(res, 404);
  url.searchParams.delete('aipath'); url.searchParams.delete('as');

  let page, body;
  try {
    const headers = { 'user-agent': 'dandydesign-ai-page', accept: 'text/html' }; // not an AI tool's name, so it isn't sent back here
    if (req.headers.cookie) headers.cookie = req.headers.cookie; // an AI browsing for someone can hold the reader pass
    page = await fetch((/^localhost(:|$)/.test(host) ? 'http://' : 'https://') + host + path + url.search, { headers, redirect: 'manual', signal: AbortSignal.timeout(8000) });
    body = Buffer.from(await page.arrayBuffer());
  } catch (e) {
    console.error('ai page fetch failed:', e.message);
    res.setHeader('Retry-After', '5'); return a.send(res, 503);
  }
  if (tool && req.method === 'GET' && page.status === 200 && /text\/html/.test(page.headers.get('content-type') || '') && !a.tooMany('ai:' + a.clientIp(req), 60, 10 * 60000)) {
    const q = a.getRunner(), clean = a.cleanPath(path);
    // the page never waits long for the count, and never depends on it
    if (q && clean) await Promise.race([new Promise(r => setTimeout(r, 2000)),
      a.ensureSchema(q).then(() => a.recordLookup(q, tool, clean)).catch(e => console.error('ai lookup failed:', e.message))]);
  }
  for (const h of ['content-type', 'location', 'link', 'x-robots-tag']) if (page.headers.get(h)) res.setHeader(h, page.headers.get(h));
  const cookies = page.headers.getSetCookie ? page.headers.getSetCookie() : [];
  if (cookies.length) res.setHeader('Set-Cookie', cookies);
  res.setHeader('Cache-Control', 'no-store');
  res.statusCode = page.status;
  return res.end(req.method === 'HEAD' ? undefined : body);
};
