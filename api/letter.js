// GET /newsletters/<slug>  (vercel.json routes it here as /api/letter?slug=<slug>)
// One newsletter letter as a page, in the v3 design she approved (Dec 18, 2026): the letter on a white sheet
// with a letterhead, then three more letters.
//
// The real lock (Dec 22, 2026): browsers with a reader pass (api/_pass.js) get the whole letter. Everyone else
// gets the opening paragraphs and an unlock card; the rest of the letter isn't in the page at all, so reading the
// page source (or asking an AI tool to) shows nothing more. The opening stays public so Google and LinkedIn
// previews work. Title, description and image are in the HTML from the server, for link previews.
//
// Her step 3 cuts and fixes are applied before anything is shown (api/_letters.js, api/_letter-edits.js).

const L = require('./_letters');
const LB = require('./_letterbody');
const P = require('./_pass');

const SITE = 'https://dandydesign.ca'; // the site's main address, as in sitemap.xml and the other pages' canonical links
function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function nice(d) { return new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }); }
function short(d) { return new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }); }
function minutes(text) { return Math.max(1, Math.round(text.split(/\s+/).filter(Boolean).length / 230)); }

const NAV = `<a href="#main" class="skip-nav">Skip to main content</a>
  <nav class="nav" aria-label="Main navigation">
    <div class="nav-inner">
      <a href="/" class="nav-logo" aria-label="Emilie Mazurek — home"><img src="/brand_assets/Emilie rainbow@3x.png" alt="emilie mazurek" width="180" height="16"></a>
      <button class="nav-toggle" id="navToggle" aria-expanded="false" aria-controls="navLinks" aria-label="Open menu"><span></span><span></span><span></span></button>
      <ul class="nav-links" id="navLinks" role="list">
        <li><a href="/#work">work</a></li>
        <li><a href="/about">about</a></li>
        <li><a href="/community">community</a></li>
        <li><a href="/resources" aria-current="page">resources</a></li>
      </ul>
    </div>
  </nav>`;
const FOOTER = `<footer class="footer">
    <div class="footer-inner">
      <div class="footer-top">
        <div><a href="/" aria-label="emilie mazurek — home"><img src="/brand_assets/Emilie rainbow@3x.png" alt="emilie mazurek" class="footer-logo-img"></a></div>
        <nav class="footer-nav" aria-label="Footer navigation">
          <a href="/#work">work</a><a href="/about">about</a><a href="/community">community</a><a href="/resources">resources</a><a href="/links">links</a>
        </nav>
      </div>
      <div class="footer-bottom"><p class="footer-copy">© 2026 Emilie Mazurek. All rights reserved. <a href="/privacy">privacy</a></p></div>
    </div>
  </footer>`;

const CSS = `
    /* ── Newsletter letter page (v3): the letter is a sheet of paper on the manila desk ── */
    .nl { max-width: 760px; margin: 0 auto; padding: calc(var(--nav-h) + var(--space-l)) var(--space-m) var(--space-section); }
    .nl > .page-kicker { display: inline-block; margin-bottom: var(--space-m); }
    .nl-sheet { background: var(--white); border: 1px solid var(--line); border-radius: var(--radius-card); padding: var(--space-xl) 64px 64px; }
    .nl-letterhead { display: flex; justify-content: space-between; align-items: center; gap: var(--space-s); padding-bottom: var(--space-m); border-bottom: 1px solid var(--line); }
    .nl-from { display: flex; align-items: center; gap: 12px; font-size: var(--fs-small); color: var(--text-2); line-height: 1.4; }
    .nl-from img { width: 40px; height: 40px; border-radius: 50%; display: block; object-fit: cover; }
    .nl-from strong { display: block; color: var(--dark); font-weight: 700; }
    .nl-date { font-size: var(--fs-small); color: var(--text-3); white-space: nowrap; }
    .nl-title { font-size: var(--fs-h2); font-weight: 800; letter-spacing: -0.02em; line-height: 1.2; margin-top: var(--space-xl); text-wrap: balance; }
    .nl-lead { font-size: var(--fs-lead); line-height: 1.6; color: var(--text-2); margin-top: var(--space-xs); }
    .nl-read { font-size: var(--fs-small); color: var(--text-3); margin-top: var(--space-s); }
    .nl-body { margin-top: var(--space-xl); font-size: var(--fs-body); line-height: 1.75; color: var(--dark); overflow-wrap: break-word; }
    .nl-body > * + * { margin-top: var(--space-s); }
    .nl-body h2 { font-size: var(--fs-h4); font-weight: 800; line-height: 1.4; margin-top: var(--space-xl); }
    .nl-body h2 + * { margin-top: var(--space-xs); }
    .nl-body strong { font-weight: 700; }
    .nl-body a { color: var(--accent-strong); font-weight: 700; text-underline-offset: 4px; }
    .nl-body a:hover, .nl-body a:active { text-decoration-thickness: 2px; }
    .nl-body a:focus-visible { outline: 2px solid var(--focus); outline-offset: 3px; border-radius: 2px; }
    .nl-body blockquote { margin: var(--space-m) 0; padding-left: var(--space-m); border-left: 2px solid var(--dark); font-style: italic; color: var(--text-2); }
    .nl-body ol, .nl-body ul { padding-left: 1.4em; }
    .nl-body ul { list-style: disc; }
    .nl-body li + li { margin-top: var(--space-xs); }
    .nl-body figure { margin: var(--space-m) 0; }
    .nl-body figure img { display: block; max-width: 100%; height: auto; border-radius: var(--radius-sm); border: 1px solid var(--line); }
    .nl-body figure a { display: inline-block; border-radius: var(--radius-sm); }
    .nl-body hr { border: 0; border-top: 1px solid var(--line); margin: var(--space-xl) 0; }
    /* Buttons kept in a letter are real site buttons (her ask, Dec 22): the main dark button */
    .nl-body .nl-btn-row { margin-top: var(--space-m); }
    .nl-body a.nl-btn { display: inline-flex; align-items: center; min-height: 44px; padding: 10px 20px; background: var(--dark); color: var(--white); border-radius: var(--radius-sm); font-size: var(--fs-small); font-weight: 700; text-decoration: none; transition: transform .15s ease, opacity .15s ease; }
    .nl-body a.nl-btn:hover { opacity: .88; }
    .nl-body a.nl-btn:active { transform: scale(.98); }
    .nl-body a.nl-btn:focus-visible { outline: 2px solid var(--focus); outline-offset: 3px; }

    /* Locked: the opening, a fade, then the unlock card */
    .nl-body.is-teaser { position: relative; }
    .nl-body.is-teaser::after { content: ""; position: absolute; left: 0; right: 0; bottom: 0; height: 96px; background: linear-gradient(to bottom, rgba(255,255,255,0), var(--white)); pointer-events: none; }
    /* Locked, like the vault page (her call, Dec 22, 2026): the letter carries on as placeholder lines, and as you scroll
       the page dims and blurs around the unlock card until it sits in the middle of the screen, where the page ends. No
       footer and no "more newsletters" until they're in. Scrolling back up clears it. */
    .nl-sheet { position: relative; }
    body[data-letter-open="0"] .footer, body[data-letter-open="0"] .nl-more { display: none; }
    body[data-letter-open="0"] .nl { padding-bottom: 0; }
    body[data-letter-open="0"] .nl-sheet { padding-bottom: 0; border-bottom: 0; border-radius: var(--radius-card) var(--radius-card) 0 0; }
    .nl-lock { position: relative; padding-top: 96px; height: max(calc(96px + var(--card-h, 340px) + var(--space-xl)), calc(96px + var(--card-h, 340px) / 2 + 50vh)); }
    .nl-skel { position: absolute; inset: 0; overflow: hidden; padding-top: var(--space-s); }
    .nl-skel i { display: block; height: 12px; margin-bottom: 18px; border-radius: var(--radius-sm); background: var(--beige); }
    .nl-skel i:nth-child(5n) { margin-bottom: 34px; }
    .nl-scrim { position: fixed; inset: 0; z-index: 200; background: var(--scrim); -webkit-backdrop-filter: blur(var(--scrim-blur)); backdrop-filter: blur(var(--scrim-blur)); opacity: 0; pointer-events: none; }
    html.vp-open .nl-scrim { visibility: hidden; } /* the popup brings its own */
    body.nl-focused * { pointer-events: none; }
    body.nl-focused .nl-unlock, body.nl-focused .nl-unlock *, body.nl-focused .vp, body.nl-focused .vp *, body.nl-focused [class*=toast], body.nl-focused [class*=toast] *, body.nl-focused .pv-bar, body.nl-focused .pv-bar * { pointer-events: auto; }
    /* The card: the newsletters signup card's pink stacked form (her pick, Dec 22), the vault popup's parts in order */
    .nl-unlock { position: relative; z-index: 201; padding: var(--space-l); background: var(--pink-tint); border: 1px solid var(--pink); border-radius: var(--radius-card); }
    .nl-unlock h2 { font-size: var(--fs-h3); font-weight: 800; letter-spacing: -0.02em; line-height: 1.2; margin-bottom: var(--space-xs); text-wrap: balance; }
    .nl-unlock > p { font-size: var(--fs-small); line-height: 1.65; color: var(--text-2); margin-bottom: var(--space-m); text-wrap: pretty; }
    .nl-unlock form { display: flex; flex-direction: column; gap: var(--space-xs); }
    .nl-unlock .vp-btn { width: 100%; padding-inline: var(--space-s); white-space: nowrap; }
    .nl-unlock .vp-error::before { content: "! "; font-weight: 700; color: var(--coral); }
    /* Opening: a browser that unlocked the vault before is let in quietly (vault.js). The card never shows; the same
       placeholder lines pulse, then the rest of the letter fades in where they were. No reload, no scroll change. */
    .nl-status { position: absolute; width: 1px; height: 1px; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
    html:not(.nl-opening) .nl-status { display: none; }
    html.nl-opening .nl-unlock, html.nl-opening .nl-scrim { display: none; }
    html.nl-opening .nl-skel i { animation: nlPulse 1.1s ease-in-out infinite; }
    html.nl-opening .nl-skel i:nth-child(3n+2) { animation-delay: .15s; } html.nl-opening .nl-skel i:nth-child(3n) { animation-delay: .3s; }
    @keyframes nlPulse { 0%, 100% { opacity: 1; } 50% { opacity: .45; } }
    .nl-lock.is-leaving { position: absolute; left: 64px; right: 64px; pointer-events: none; opacity: 0; transition: opacity .3s ease; }
    .nl-scrim.is-leaving { opacity: 0 !important; transition: opacity .3s ease; }
    .nl-in { animation: nlIn .45s ease-out both; }
    .nl-in:focus { outline: none; }
    html.nl-reveal .nl-body { animation: nlIn .3s ease-out both; }
    @keyframes nlIn { from { opacity: 0; } to { opacity: 1; } }
    @media (prefers-reduced-motion: reduce) { html.nl-opening .nl-skel i, .nl-in, html.nl-reveal .nl-body { animation: none; } .nl-lock.is-leaving, .nl-scrim.is-leaving { transition: none; } }
    .nl-fine { font-size: var(--fs-small); line-height: 1.6; color: var(--text-3); margin: var(--space-xs) 0 0; text-wrap: pretty; }
    .nl-fine a { color: inherit; font-weight: 400; text-decoration: underline; text-underline-offset: 3px; }
    .nl-fine a:hover, .nl-fine a:active { text-decoration-thickness: 2px; }

    .nl-error { margin-top: var(--space-xl); font-size: var(--fs-body); color: var(--text-2); }

    .nl-more { margin-top: var(--space-section); }
    .nl-more h2 { font-size: var(--fs-h2); font-weight: 800; letter-spacing: -0.02em; }
    .nl-cards { display: grid; gap: var(--space-s); margin-top: var(--space-m); }
    .nl-card { position: relative; display: flex; flex-direction: column; gap: 4px; padding: var(--space-m) calc(var(--space-m) * 2) var(--space-m) var(--space-m); background: var(--white); border: 1px solid var(--line); border-radius: var(--radius-card); text-decoration: none; color: var(--dark); transition: transform .2s ease, border-color .2s ease; }
    .nl-card:hover { transform: translateY(-3px); border-color: var(--text-3); }
    .nl-card:active { transform: translateY(-2px); }
    .nl-card:focus-visible { outline: 2px solid var(--focus); outline-offset: 3px; }
    .nl-card-title { font-size: var(--fs-h4); font-weight: 800; line-height: 1.4; }
    .nl-card-desc { font-size: var(--fs-small); color: var(--text-2); line-height: 1.6; }
    .nl-card-date { font-size: var(--fs-small); color: var(--text-3); }
    .nl-card-arrow { position: absolute; top: var(--space-m); right: var(--space-m); color: var(--dark); opacity: 0; transition: opacity .2s ease, transform .2s ease; }
    .nl-card:hover .nl-card-arrow, .nl-card:focus-visible .nl-card-arrow { opacity: 1; transform: translate(3px,-3px); }

    @media (max-width: 639px) {
      .nl { padding-left: 12px; padding-right: 12px; }
      .nl > .page-kicker { margin-left: 12px; }
      .nl-sheet { padding: var(--space-m) 20px var(--space-xl); }
      .nl-letterhead { flex-wrap: wrap; }
      .nl-unlock { padding: var(--space-m); }
      .nl-lock.is-leaving { left: 20px; right: 20px; }
      .nl-more { padding: 0 12px; }
    }
    @media (prefers-reduced-motion: reduce) { .nl-card, .nl-card-arrow, .nl-body a.nl-btn { transition: none; } }`;

// Staging only: every version of the page, one press each. The last three answer the email check with a stand-in reply
// (nothing is sent to Kit), so Emilie can see what someone in that group sees.
const VERSIONS = [['new', 'locked'], ['opening', 'opening'], ['', 'unlocked'], ['unconfirmed', 'never confirmed'], ['bounced', 'bounced email'], ['nocookies', 'cookies off']];
function previewBar(path, as, open) {
  const link = ([v, name]) => `<a href="${path + (v ? '?as=' + v : '')}"${(v ? as === v || (v === 'new' && !as && !open) : open) ? ' aria-current="true"' : ''}>${name}</a>`;
  return `<style>
    .pv-bar { position: fixed; left: 50%; bottom: var(--space-s); transform: translateX(-50%); z-index: 1100; display: flex; overflow-x: auto; gap: 4px; padding: var(--space-xs); width: max-content; max-width: calc(100vw - 24px); background: var(--dark); border-radius: var(--radius-card); font-size: var(--fs-small); white-space: nowrap; }
    .pv-bar a { flex-shrink: 0; display: inline-flex; align-items: center; min-height: 44px; padding: 0 12px; color: var(--white); font-weight: 700; text-decoration: none; border-radius: var(--radius-sm); }
    .pv-bar a:hover { text-decoration: underline; text-underline-offset: 4px; }
    .pv-bar a:active { transform: scale(.98); }
    .pv-bar a:focus-visible { outline: 2px solid var(--white); outline-offset: -4px; }
    .pv-bar a[aria-current] { background: var(--white); color: var(--dark); }
  </style>
  <nav class="pv-bar" aria-label="Preview only: letter version">${VERSIONS.map(link).join('')}</nav>
  <script>(function(){
    var as='${as}',real=window.fetch,on=document.querySelector('.pv-bar [aria-current]');if(on)on.scrollIntoView({inline:'center',block:'nearest'});
    function play(){document.documentElement.classList.add('nl-opening');document.body.classList.remove('nl-focused');
      setTimeout(function(){window.Vault.openLetter('welcome back 👋 your letters are open.');},2000);}
    document.addEventListener('letter:opened',function(e){var n=as!=='nocookies'&&e.detail.querySelector('.pv-bar');if(n)document.querySelector('.pv-bar').replaceWith(document.importNode(n,true));});
    document.addEventListener('click',function(e){var a=e.target.closest('.pv-bar a');
      if(a&&/as=opening/.test(a.search)&&document.body.dataset.letterOpen==='0'&&as!=='unconfirmed'){e.preventDefault();play();}});
    if(as==='opening')addEventListener('load',play);
    if(!/^(unconfirmed|bounced|nocookies)$/.test(as))return;
    window.turnstile={render:function(el,o){setTimeout(function(){o.callback('preview');},300);return 1;},reset:function(){}};
    function say(o){return new Promise(function(r){setTimeout(function(){r(new Response(JSON.stringify(o),{headers:{'Content-Type':'application/json'}}));},600);});}
    window.fetch=function(u,o){u=String(u);
      if(u==='/api/vault-status')return say({status:'inbox'});
      if(u==='/api/vault-resend')return say({status:'sent'});
      if(u==='/api/vault-check'){
        if(as==='bounced')return say({status:'undeliverable'});
        if(as==='unconfirmed')return say({status:'inbox',returning:true,poll:'preview',provider:{name:'Gmail',url:'https://mail.google.com/'}});
        return real(location.pathname).then(function(r){return r.text();}).then(function(h){var d=new DOMParser().parseFromString(h,'text/html');
          var b=d.querySelector('.nl-body').innerHTML; /* no pass in this browser: placeholder text, never the letter */
          if(d.body.dataset.letterOpen!=='1')for(var i=0;i<8;i++)b+='<p>(Preview: the rest of the letter shows here. This browser has not unlocked it, so this is filler text to show the layout.)</p>';
          return say({status:'open',letter:b});});}
      if(as==='nocookies'&&u===location.pathname)return real(u+'?as=new',o);
      return real(u,o);};
    addEventListener('load',function(){scrollTo(0,document.documentElement.scrollHeight);
      setTimeout(function(){document.getElementById('nlUnlockEmail').value='jamie@example.com';document.querySelector('#nlUnlockForm .vp-btn').click();},900);});
  })();</script>`;
}

function page({ title, desc, path, body, status, robots, extraHead, open, as, bar }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(desc)}">
  ${robots ? `<meta name="robots" content="${robots}">` : ''}
  <link rel="canonical" href="${SITE + path}">
  <meta property="og:type" content="article">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(desc)}">
  <meta property="og:url" content="${SITE + path}">
  <meta property="og:image" content="${SITE}/brand_assets/Social%20sharing.jpg">
  <meta name="twitter:card" content="summary_large_image">
  ${extraHead || ''}
  <script>/* before first paint (see vault.js): placeholder for browsers that unlocked the vault, fade-in after unlocking */
  (function(){try{var d=document.documentElement,q=location.search;
  if(sessionStorage.getItem('em_letter_reveal')){sessionStorage.removeItem('em_letter_reveal');d.classList.add('nl-reveal');}
  if(${open ? 'true' : 'false'})return;
  var note=localStorage.getItem('em_vault_unlocked')==='1'||/[?&]key=/.test(q);
  if(${as === 'opening' ? 'true' : 'false'}){d.classList.add('nl-opening');return;}
  if(note&&!/[?&]as=/.test(q)&&sessionStorage.getItem('em_letter_pass_tried')!=='1'){d.classList.add('nl-opening');setTimeout(function(){d.classList.remove('nl-opening');},9000);}}catch(e){}})();</script>
  <link rel="icon" href="/brand_assets/Rainbow Favicon Bold.svg">
  <link rel="stylesheet" href="/styles.css">
  <style>${CSS}</style>
  <script src="/track.js" defer></script>
</head>
<body${status}>
  ${NAV}
  <main id="main">
    <div class="nl">
      <a href="/resources/?area=newsletters" class="text-link page-kicker">← back to newsletters</a>
      ${body}
    </div>
  </main>
  ${FOOTER}
  <script src="/nav.js"></script>
  <script src="/vault.js"></script>
  ${bar || ''}
</body>
</html>`;
}

function moreCards(all, slug) {
  const i = all.findIndex(l => l.slug === slug);
  // the next three letters around this one: newer first, then older, wrapping round
  const pick = [];
  for (let k = 1; pick.length < 3 && k < all.length; k++) {
    const a = all[(i - k + all.length) % all.length], b = all[(i + k) % all.length];
    if (a && a.slug !== slug && !pick.includes(a)) pick.push(a);
    if (pick.length < 3 && b && b.slug !== slug && !pick.includes(b)) pick.push(b);
  }
  return `<section class="nl-more" aria-labelledby="moreTitle">
        <h2 id="moreTitle">more newsletters</h2>
        <div class="nl-cards">${pick.slice(0, 3).map(l => `
          <a class="nl-card" href="/newsletters/${l.slug}" data-analytics="newsletter-more:${l.slug}">
            <span class="nl-card-arrow" aria-hidden="true">↗</span>
            <span class="nl-card-title">${esc(l.title)}</span>
            <span class="nl-card-desc">${esc(l.desc)}</span>
            <span class="nl-card-date">${esc(short(l.date))}</span>
          </a>`).join('')}
        </div>
      </section>`;
}

// Tells Google the email lock is a sign-up wall, like the other vault pages. .vault-part marks what the lock covers.
function wall(title, desc, path, date) {
  const who = { '@type': 'Person', name: 'Emilie Mazurek', url: SITE + '/about' };
  return '<script type="application/ld+json">' + JSON.stringify({ '@context': 'https://schema.org', '@type': 'Article', headline: title, description: desc,
    url: SITE + path, datePublished: date, author: who, isAccessibleForFree: false,
    hasPart: { '@type': 'WebPageElement', isAccessibleForFree: false, cssSelector: '.vault-part' } }).replace(/</g, '\\u003c') + '</script>';
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  const slug = String((req.query && req.query.slug) || '').toLowerCase();
  const meta = L.LETTERS.find(l => l[0] === slug);
  const path = '/newsletters/' + slug;

  let letters = null;
  try { letters = await L.load(); } catch (e) { console.error('letter: ' + (e && e.message)); }
  const letter = letters && letters.find(l => l.slug === slug);

  if (!meta || (letters && !letter)) {
    // unknown, or left off the site (her call): back to the list
    res.statusCode = 307;
    res.setHeader('Location', '/resources/?area=newsletters');
    return res.end();
  }
  const [, , title, desc, date] = meta;

  if (!letter) {
    res.statusCode = 503;
    return res.end(page({
      title: title + ' — newsletters — Emilie Mazurek', desc, path, status: '', robots: 'noindex',
      body: `<div class="nl-sheet"><h1 class="nl-title">${esc(title)}</h1><p class="nl-error" role="alert">This letter can't load right now. Try again in a minute.</p></div>`
    }));
  }

  // Staging only (never drawn on the live site): a bar to swap between the locked, opening and unlocked versions
  // (her ask, Dec 22, 2026). It can only lock a letter: "unlocked" still needs this browser's own reader pass.
  const preview = process.env.VERCEL_ENV !== 'production';
  const as = preview && /^(new|opening|unconfirmed|bounced|nocookies)$/.test(String(req.query.as || '')) ? req.query.as : '';
  const open = !as && P.valid(req);
  const shown = open ? letter.blocks : LB.teaser(letter.blocks);
  const head = `<div class="nl-letterhead">
          <div class="nl-from"><img src="/brand_assets/headshot-pink.jpg" alt="" width="40" height="40"><span><strong>emilie mazurek</strong>ux resources with emilie</span></div>
          <p class="nl-date">sent <time datetime="${date}">${esc(nice(date))}</time></p>
        </div>
        <h1 class="nl-title">${esc(title)}</h1>
        <p class="nl-lead">${esc(desc)}</p>
        <p class="nl-read">${minutes(letter.text)} min read</p>`;
  const widths = [92, 100, 96, 88, 54, 100, 94, 90, 98, 62];
  const unlock = open ? '' : `
        <div class="nl-lock vault-part" id="nlLock">
        <div class="nl-skel" aria-hidden="true">${Array.from({ length: 40 }, (_, i) => `<i style="width:${widths[i % 10]}%"></i>`).join('')}</div>
        <p class="nl-status" role="status">opening your letter…</p>
        <section class="nl-unlock" id="nlUnlock" aria-labelledby="unlockTitle">
          <h2 id="unlockTitle">pop in your email to read it.</h2>
          <p>Unlock every past letter and get new ones as I send them.</p>
          <form id="nlUnlockForm" method="post" novalidate>
            <label class="vp-label" for="nlUnlockEmail">your email</label>
            <input class="vp-input" id="nlUnlockEmail" name="email" type="email" autocomplete="email" aria-describedby="nlUnlockError nlUnlockFine" required>
            <p class="vp-error" id="nlUnlockError" role="alert" hidden></p>
            <button class="vp-btn" type="submit" data-analytics="newsletter-unlock:${slug}">unlock this letter</button>
            <p class="nl-fine" id="nlUnlockFine">Already subscribed? Use the same email.<br>Unsubscribe any time. <a href="/privacy">Privacy</a></p>
          </form>
        </section>
        </div>`;
  const body = `<article class="nl-sheet">
        ${head}
        <div class="nl-body${open ? '' : ' is-teaser'}">${LB.render(shown)}</div>${unlock}
      </article>
      ${moreCards(letters, slug)}${open ? '' : '\n      <div class="nl-scrim" id="nlScrim" aria-hidden="true"></div>'}`;
  // data-letter tells vault.js this is a letter page: the popup opens with this letter, and unlocking adds the rest of the letter
  const status = ` data-letter="${slug}" data-letter-title="${esc(title)}" data-letter-date="${esc(short(date))}" data-letter-open="${open ? '1' : '0'}"`;
  res.statusCode = 200;
  return res.end(page({ title: title + ' — newsletters — Emilie Mazurek', desc, path, body, status, open, as, extraHead: wall(title, desc, path, date), bar: preview ? previewBar(path, as, open) : '' }));
};
