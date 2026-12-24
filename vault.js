/* The Vault popup, shared by /resources, /ux-portfolios and /case-study-to-presentation.
   Styles: "Vault popup" section in styles.css. Server: api/vault-check.js and api/vault-status.js.

   How someone gets in:
   1. A browser that unlocked before (localStorage em_vault_unlocked = '1') just opens.
   2. ?key=vault-7h2k9p (Kit's confirm redirect) opens and remembers.
   3. Their email, checked against Kit: confirmed → opens now; new or unconfirmed → "check your inbox",
      then this tab checks Kit every 15 s for 10 min, plus an "I've confirmed" link.

   Resources shows a locked Vault as a preview with its own email form (Vault.submitInline); card clicks call
   Vault.open(next) so the unlock or the confirm link takes them to that card's page.

   Pages:
   - Add data-vault-gate to the part that fades on a locked visit (it becomes inert),
     data-vault-swap to a control the unlock button should replace in place, and
     data-vault-autoopen on <body> to open the popup on load.
   - Listen for the "vault:unlocked" event on document to react (e.g. Resources opens the Vault area).
*/
(function () {
  var TOKEN = 'vault-7h2k9p';
  var FLAG = 'em_vault_unlocked';
  var SITEKEY = '0x4AAAAAAGx4A3_5aYb5wDYj'; // Cloudflare Turnstile "dandydesign vault" (Invisible). Public by design.
  var POLL_EVERY = 15000;
  var POLL_FOR = 10 * 60000;
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  function remembered() { try { return localStorage.getItem(FLAG) === '1'; } catch (e) { return false; } }
  function remember() { try { localStorage.setItem(FLAG, '1'); } catch (e) {} }
  function hasKey() { try { return new URLSearchParams(location.search).get('key') === TOKEN; } catch (e) { return false; } }

  // Preview only (staging and local): ?as=new shows any page as a first-time visitor sees it, ?as=subscriber as an
  // unlocked browser sees it. Nothing is remembered or forgotten. Ignored on dandydesign.ca.
  var previewAs = null;
  try { if (/(^|[.-])staging[.-]|^localhost$|^127\.0\.0\.1$/.test(location.hostname)) previewAs = new URLSearchParams(location.search).get('as'); } catch (e) {}
  var arrivedWithKey = hasKey() && !remembered();
  var unlocked = previewAs === 'subscriber' || (previewAs !== 'new' && (remembered() || hasKey()));
  if (hasKey()) remember();
  if (hasKey()) window.emVaultLink = true; // for track.js: the page takes ?key= out of the address before it runs
  // A letter page (/newsletters/<slug>, Dec 22, 2026) has the real lock: the server decides from the reader pass
  // (api/_pass.js) and says so in data-letter-open. The browser note and ?key= can't open it.
  var letterPage = document.body && document.body.getAttribute('data-letter');
  var hadVaultNote = false;
  if (letterPage) {
    hadVaultNote = (!previewAs || previewAs === 'subscriber') && remembered();
    unlocked = document.body.getAttribute('data-letter-open') === '1';
    if (unlocked) remember(); // so Resources treats this browser as unlocked too
  }
  document.documentElement.classList.toggle('vault-locked', !unlocked);

  /* ── Markup ───────────────────────────────────────────────── */
  var FAN =
    '<div class="vp-fan" aria-hidden="true">' +
      '<div class="vp-card"><span class="vp-tag vp-tag--made">Made by me</span><span class="vp-card-name">UX case study to presentation</span><span class="vp-card-desc">My Claude skill that turns your case study into a story-led deck.</span></div>' +
      '<div class="vp-card"><span class="vp-tag vp-tag--made">Made by me</span><img class="vp-card-img" src="/ux-portfolios/portfolio-thumbs/airla-fan.png" alt=""><span class="vp-card-name">+50 UX portfolios for inspiration</span></div>' +
      '<div class="vp-card"><span class="vp-tag vp-tag--eye">Caught my eye</span><span class="vp-card-name">36 UX research templates</span><span class="vp-card-desc">Plans, guides and synthesis boards, ready to copy.</span></div>' +
    '</div>';

  // Newsletters (Resources): the letter they clicked, as a sheet like the issue page, with two more behind it
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function lettersHtml(title, date) {
    var lines = '<span class="vp-sheet-line" style="width:100%"></span><span class="vp-sheet-line" style="width:94%"></span><span class="vp-sheet-line" style="width:98%"></span><span class="vp-sheet-line" style="width:62%"></span>';
    return '<div class="vp-letters" aria-hidden="true">' +
      '<div class="vp-sheet vp-sheet--back vp-sheet--l">' + lines + '</div>' +
      '<div class="vp-sheet vp-sheet--back vp-sheet--r">' + lines + '</div>' +
      '<div class="vp-sheet vp-sheet--front">' +
        '<div class="vp-sheet-head"><img src="/brand_assets/headshot-pink.jpg" alt="" width="40" height="40"><span class="vp-sheet-from"><strong>emilie mazurek</strong>ux resources with emilie</span><span class="vp-sheet-date">' + esc(date) + '</span></div>' +
        '<p class="vp-sheet-title">' + esc(title) + '</p>' + lines + lines +
      '</div>' +
    '</div>';
  }
  var FINE = 'Already subscribed? Use the same email. Unsubscribe any time. <a href="/privacy">Privacy</a>';
  var COPY = {
    vault: {
      title: 'the good stuff is in here.',
      desc: 'Unlock the resources I keep coming back to, and get my newsletter with new tools and lessons as I find them.'
    },
    newsletter: {
      title: 'pop in your email to read it.',
      desc: 'Unlock every past letter and get new ones as I send them.',
      btn: 'unlock this letter',
      opens: 'every letter'
    }
  };
  // Each Vault page names what its button unlocks (Emilie, Dec 21, 2026).
  function spot() {
    var p = location.pathname;
    if (/^\/ux-portfolios(\/|$)/.test(p)) return { btn: 'unlock the portfolios', opens: 'the portfolios' };
    if (/^\/claude-skills(\/|$)/.test(p)) return { btn: 'unlock the skills', opens: 'the skills' };
    if (/^\/case-study-to-presentation(\/|$)/.test(p)) return { btn: 'unlock this skill', opens: 'this skill' };
    return { btn: 'unlock the vault', opens: 'the vault' };
  }
  function copyFor(k) {
    var c = COPY[k], s = k === 'vault' ? spot() : {};
    return { title: c.title, desc: c.desc, btn: c.btn || s.btn, opens: c.opens || s.opens };
  }
  var kind = 'vault';

  var HTML =
    '<div class="vp-backdrop" data-vp-close></div>' +
    '<div class="vp-card-wrap" role="dialog" aria-modal="true" aria-labelledby="vpTitle" aria-describedby="vpDesc">' +
      '<button class="vp-close" type="button" aria-label="Close" data-vp-close><svg viewBox="0 0 18 18" aria-hidden="true"><path d="M4 4l10 10M14 4 4 14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></button>' +
      '<div class="vp-media">' + FAN + '</div>' +
      '<div class="vp-step" data-step="form">' +
        '<h2 class="vp-title" id="vpTitle">the good stuff is in here.</h2>' +
        '<p class="vp-desc" id="vpDesc"></p>' +
        '<form class="vp-form" method="post" novalidate>' +
          '<label class="vp-label" for="vpEmail">your email</label>' +
          '<input class="vp-input" id="vpEmail" name="email" type="email" autocomplete="email" aria-describedby="vpError" required>' +
          '<div class="vp-trap" aria-hidden="true"><label for="vpWebsite">Leave this empty</label><input id="vpWebsite" name="website" type="text" tabindex="-1" autocomplete="off"></div>' +
          '<p class="vp-error" id="vpError" role="alert" hidden></p>' +
          '<button class="vp-btn" type="submit"><span class="vp-btn-text"></span><span class="vp-spinner" aria-hidden="true"></span></button>' +
        '</form>' +
        '<p class="vp-fine">' + FINE + '</p>' +
      '</div>' +
      '<div class="vp-step" data-step="inbox" hidden>' +
        '<h2 class="vp-title" id="vpInboxTitle" tabindex="-1">check your inbox.</h2>' +
        '<p class="vp-desc" id="vpInboxDesc"></p>' +
        '<button class="vp-btn vp-resend" type="button" hidden><span class="vp-btn-text">send me a new confirm email</span><span class="vp-spinner" aria-hidden="true"></span></button>' +
        '<a class="vp-btn vp-open-mail" href="#" target="_blank" rel="noopener" hidden></a>' +
        '<p class="vp-fine vp-spam">Not there in a minute? Check your spam.</p>' +
        '<p class="vp-note" id="vpInboxNote" role="status" hidden></p>' +
        '<div class="vp-links">' +
          '<button type="button" class="vp-link" data-vp-confirmed>I’ve confirmed</button>' +
          '<button type="button" class="vp-link" data-vp-change>wrong email? change it</button>' +
        '</div>' +
      '</div>' +
      '<div class="vp-turnstile" aria-hidden="true"></div>' +
    '</div>';

  /* ── Funnel steps for backstage (track.js sends them; nothing typed is ever sent) ── */
  // Each step counts once per page for each way in, so a visitor who taps the field three times is one start.
  var stepsSent = {};
  function funnelStep(label, target, every) {
    // Newsletters (the popup's newsletter version and the signup card): one general way in, "newsletters" (her call, Dec 21, 2026).
    // They never fire locked-view, so they don't change the Vault funnel's counts; a per-letter breakdown is a possible fast follow.
    if (kind === 'newsletter' && /^(ask-seen|field-start|submit|popup-close)$/.test(label)) target = 'newsletters';
    var key = label + ':' + (target || '');
    if (!every && stepsSent[key]) return;
    stepsSent[key] = true;
    try { (window.emq = window.emq || []).push({ label: label, target: target || null }); } catch (e) {}
  }
  var answered = false;  // the popup showed a result (inbox or open), so closing it isn't a drop-off

  var root, lastFocus, pollTimer, pollUntil, pollToken, tsWidget, tsToken, tsWaiters = [];
  var pendingNext = null; // a Vault page a locked card click was heading to (our own pages only)
  function safeNext(path) { return typeof path === 'string' && /^\/(claude-skills|case-study-to-presentation|ux-portfolios|newsletters\/[a-z0-9-]+)(\/|\?|$)/.test(path) ? path : null; }
  var tsState = 'not loaded'; // where Cloudflare's check is up to (used to skip waiting after an error)

  function build() {
    if (root) return;
    root = document.createElement('div');
    root.className = 'vp';
    root.hidden = true;
    root.innerHTML = HTML;
    inboxEl = root.querySelector('[data-step="inbox"]');
    document.body.appendChild(root);
    root.querySelectorAll('[data-vp-close]').forEach(function (el) { el.addEventListener('click', close); });
    root.querySelector('.vp-form').addEventListener('submit', function (e) { inline = null; onSubmit(e); });
    root.querySelector('[data-vp-change]').addEventListener('click', function () { stopPolling(); backToForm(''); });
    inboxEl.querySelector('[data-vp-confirmed]').addEventListener('click', function () { checkNow(true); });
    inboxEl.querySelector('.vp-resend').addEventListener('click', resend);
    root.querySelector('#vpEmail').addEventListener('input', function () { setError(''); funnelStep('field-start', 'popup'); });
    root.querySelector('#vpEmail').addEventListener('pointerdown', function () { funnelStep('field-start', 'popup'); });
  }

  /* ── Open / close ─────────────────────────────────────────── */
  function setInert(on) {
    Array.prototype.forEach.call(document.body.children, function (el) {
      if (el === root || el.classList.contains('vp-toast') || el.tagName === 'SCRIPT') return;
      if (on) { if (!el.inert) { el.inert = true; el.dataset.vpInert = '1'; } }
      else if (el.dataset.vpInert) { el.inert = false; delete el.dataset.vpInert; }
    });
  }
  function setKind(opts) {
    kind = opts && opts.kind === 'newsletter' ? 'newsletter' : 'vault';
    var c = copyFor(kind);
    root.querySelector('#vpTitle').textContent = c.title;
    root.querySelector('#vpDesc').textContent = c.desc;
    root.querySelector('.vp-form .vp-btn-text').textContent = c.btn;
    root.querySelector('.vp-card-wrap').classList.toggle('vp--newsletter', kind === 'newsletter');
    root.querySelector('.vp-media').innerHTML = kind === 'newsletter' ? lettersHtml(opts.title || '', opts.date || '') : FAN;
  }
  function open(next, opts) {
    if (unlocked) return;
    build();
    if (!root.hidden) return;
    if (hosted) { unhost(); showStep('inbox'); } // a card on the page was showing "check your inbox": the popup carries on from there
    pendingNext = safeNext(next);
    setKind(opts);
    lastFocus = document.activeElement;
    funnelStep('ask-seen', 'popup');
    answered = false; inline = null;
    root.hidden = false;
    document.documentElement.classList.add('vp-open');
    setInert(true);
    loadTurnstile();
    var step = root.querySelector('.vp-step:not([hidden])');
    var focusEl = step.dataset.step === 'form' ? root.querySelector('#vpEmail') : inboxEl.querySelector('#vpInboxTitle');
    focusEl.focus();
    document.addEventListener('keydown', onKey);
  }
  function close() {
    if (!root || root.hidden) return;
    if (!answered && !unlocked) funnelStep('popup-close', 'popup', true);
    root.hidden = true;
    pendingNext = null;
    document.documentElement.classList.remove('vp-open');
    setInert(false);
    document.removeEventListener('keydown', onKey);
    var cta = document.querySelector('.vault-gate-cta button');
    if (lastFocus && lastFocus !== document.body && document.contains(lastFocus) && !lastFocus.closest('[inert]')) lastFocus.focus();
    else if (cta) cta.focus();
  }
  function onKey(e) {
    if (e.key === 'Escape') { close(); return; }
    if (e.key !== 'Tab') return;
    var f = Array.prototype.filter.call(root.querySelectorAll('a[href], button, input:not([tabindex="-1"])'), function (el) {
      return !el.hidden && el.offsetParent !== null && !el.disabled;
    });
    if (!f.length) return;
    var first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
  function showStep(name) {
    root.querySelectorAll('.vp-step').forEach(function (s) { s.hidden = s.dataset.step !== name; });
    if (hosted) return;
    var card = root.querySelector('.vp-card-wrap');
    card.setAttribute('aria-labelledby', name === 'form' ? 'vpTitle' : 'vpInboxTitle');
    card.setAttribute('aria-describedby', name === 'form' ? 'vpDesc' : 'vpInboxDesc');
    root.querySelector('.vp-media').hidden = name !== 'form';
  }

  /* ── Turnstile (invisible bot check) ──────────────────────── */
  function loadTurnstile() {
    if (window.turnstile) return renderTurnstile();
    if (document.getElementById('cf-turnstile-js')) return;
    window.vaultTurnstileReady = renderTurnstile;
    var s = document.createElement('script');
    s.id = 'cf-turnstile-js';
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=vaultTurnstileReady';
    s.async = true; s.defer = true;
    s.onerror = function () { tsState = 'error script blocked'; var w = tsWaiters; tsWaiters = []; w.forEach(function (fn) { fn(null); }); }; // an ad blocker: don't keep them waiting
    tsState = 'loading';
    document.head.appendChild(s);
  }
  function renderTurnstile() {
    if (tsWidget !== undefined || !window.turnstile) return;
    tsState = 'running';
    tsWidget = window.turnstile.render(root.querySelector('.vp-turnstile'), {
      sitekey: SITEKEY,
      action: 'vault-unlock',
      callback: function (t) { tsState = 'ok'; tsToken = t; var w = tsWaiters; tsWaiters = []; w.forEach(function (fn) { fn(t); }); },
      'expired-callback': function () { tsState = 'expired, retrying'; tsToken = null; window.turnstile.reset(tsWidget); },
      'error-callback': function (code) { tsState = 'error ' + code; tsToken = null; var w = tsWaiters; tsWaiters = []; w.forEach(function (fn) { fn(null); }); }
    });
  }
  // Cloudflare's advice for a failed check (300***/600***): retry, then verify another way.
  // So: wait for a pass; if none, ask Cloudflare to check once more; if still none, send without one
  // and the server applies a much stricter attempt limit instead.
  function waitForToken(ms) {
    if (tsToken) { var t = tsToken; tsToken = null; return Promise.resolve(t); }
    return new Promise(function (resolve) {
      var done = false;
      function finish(t) { if (done) return; done = true; tsToken = null; resolve(t); }
      tsWaiters.push(finish);
      setTimeout(function () { finish(null); }, ms);
    });
  }
  function getToken() {
    // If the check already failed before they pressed the button, go straight to the retry.
    var first = /^error/.test(tsState) ? Promise.resolve(null) : waitForToken(8000);
    return first.then(function (t) {
      if (t || !window.turnstile || tsWidget === undefined) return t;
      tsState += ', retried';
      window.turnstile.reset(tsWidget);
      return waitForToken(8000);
    });
  }
  function freshToken() { if (window.turnstile && tsWidget !== undefined) window.turnstile.reset(tsWidget); }

  /* ── Submit ───────────────────────────────────────────────── */
  // The email cards on the page (submitInline) show their own progress, errors and next step. The popup's "check your inbox"
  // step moves into the card in place of its form, and back out when they change the email or open the popup.
  var inline = null, hosted = null, inboxEl = null;
  // The swap changes the card's height, so the locked page's end moves: stay at it, with the card centred and the page dimmed
  function keepFocus() {
    var b = document.body.classList;
    if (!b.contains('vault-focused') && !b.contains('nl-focused')) return function () {};
    return function () { requestAnimationFrame(function () { requestAnimationFrame(function () { window.scrollTo(0, document.documentElement.scrollHeight); }); }); };
  }
  function settle() { var stay = keepFocus(); window.dispatchEvent(new Event('resize')); stay(); } // the card's text changed
  function host(ui) {
    var stay = keepFocus();
    hosted = ui; inboxEl.hidden = false;
    ui.host.appendChild(inboxEl); ui.host.classList.add('vp-swapped');
    window.dispatchEvent(new Event('resize')); // the locked vault measures its card
    stay();
  }
  function unhost() {
    if (!hosted) return;
    var stay = unlocked ? function () {} : keepFocus();
    hosted.host.classList.remove('vp-swapped'); hosted = null;
    inboxEl.hidden = true; root.querySelector('.vp-card-wrap').insertBefore(inboxEl, root.querySelector('.vp-turnstile'));
    window.dispatchEvent(new Event('resize'));
    stay();
  }
  function backToForm(message) {
    var ui = hosted;
    if (ui) { unhost(); showStep('form'); ui.error(message); ui.form.querySelector('.vp-input').focus(); return; }
    showStep('form'); setError(message); root.querySelector('#vpEmail').focus();
  }
  function setError(html) {
    if (inline) { inline.error(html); return; }
    var el = root.querySelector('#vpError');
    el.innerHTML = html;
    el.hidden = !html;
    root.querySelector('#vpEmail').setAttribute('aria-invalid', html ? 'true' : 'false');
  }
  function busy(on) {
    if (inline) { inline.busy(on); return; }
    var btn = root.querySelector('.vp-form .vp-btn');
    btn.disabled = on;
    btn.classList.toggle('is-busy', on);
    btn.setAttribute('aria-busy', on ? 'true' : 'false');
  }
  var FALLBACK = 'Something went wrong. Try again, or use the <a href="/subscribe">subscribe page</a>.';

  function onSubmit(e) {
    e.preventDefault();
    var input = root.querySelector('#vpEmail');
    var email = input.value.trim();
    var way = inline ? 'banner' : 'popup';
    if (!EMAIL_RE.test(email)) { funnelStep('stop', 'format', true); setError('Please enter a valid email address.'); if (!inline) input.focus(); return; }
    funnelStep('submit', way, true);
    setError('');
    busy(true);
    getToken().then(function (token) {
      if (!token) funnelStep('stop', 'bot-check', true); // sent anyway; the server is stricter without a pass
      return fetch('/api/vault-check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email, token: token, website: root.querySelector('#vpWebsite').value, letter: letterPage || undefined })
      }).then(function (res) { return res.json().catch(function () { return { status: 'error' }; }); });
    }).then(function (data) {
      busy(false);
      freshToken();
      if (data.status === 'open') { answered = true; directLetter = data.letter || null; funnelStep('result', 'existing', true); unlock(kind === 'newsletter' ? 'welcome back 👋 your letters are open.' : 'welcome back 👋 the vault is open.'); return; }
      if (data.status === 'inbox') { answered = true; funnelStep('result', 'new', true); showInbox(email, data); return; }
      if (data.status === 'undeliverable') { funnelStep('stop', 'undeliverable', true); setError('My emails can\u2019t reach this address. Try a different one.'); if (!inline) input.focus(); return; }
      if (data.status === 'invalid') { funnelStep('stop', 'format', true); setError('Please enter a valid email address.'); if (!inline) input.focus(); return; }
      if (data.status === 'slow') { funnelStep('stop', 'too-many', true); setError('Too many tries. Wait a few minutes, then try again.'); return; }
      funnelStep('stop', 'error', true);
      setError(FALLBACK);
    }).catch(function () { busy(false); freshToken(); funnelStep('stop', 'error', true); setError(FALLBACK); });
  }

  /* ── Check your inbox ─────────────────────────────────────── */
  function escapeHtml(s) { return s.replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function showInbox(email, data) {
    // Remember this Vault page, so the confirm link (which lands on Resources) brings them back here
    var back = pendingNext || (/^\/(claude-skills|case-study-to-presentation|ux-portfolios)(\/|$)/.test(location.pathname) ? location.pathname : null);
    if (back) {
      try { localStorage.setItem('em_vault_next', JSON.stringify({ p: back, t: Date.now() })); } catch (e) {}
    }
    var who = '<span class="vp-email">' + escapeHtml(email) + '</span>';
    inboxWho = who;
    var mail = inboxEl.querySelector('.vp-open-mail');
    if (data.provider && data.provider.url) {
      mail.href = data.provider.url;
      mail.textContent = 'open ' + data.provider.name;
      mail.setAttribute('aria-label', 'open ' + data.provider.name + ' (opens in new tab)');
    } else mail.removeAttribute('href');
    inboxEl.querySelector('#vpInboxNote').hidden = true;
    pollToken = data.poll;
    inboxView(data.returning && data.poll ? 'ask' : 'sent');
    if (inline) { var ui = inline; inline = null; showStep('form'); host(ui); } else showStep('inbox');
    inboxEl.querySelector('#vpInboxTitle').focus();
    if (pollToken) startPolling();
  }
  // The inbox step has two looks (Emilie, Dec 22, 2026). 'sent': an email is on its way. 'ask': they signed up before but
  // never confirmed, so offer a new email instead of sending them digging for the old one. One button at a time.
  var inboxWho = '';
  function inboxView(view, fresh) {
    var ask = view === 'ask', mail = inboxEl.querySelector('.vp-open-mail'), btn = inboxEl.querySelector('.vp-resend');
    inboxEl.querySelector('#vpInboxTitle').textContent = ask ? 'you\u2019re almost in.' : 'check your inbox.';
    inboxEl.querySelector('#vpInboxDesc').innerHTML = ask
      ? 'You signed up with ' + inboxWho + ', but it isn\u2019t confirmed yet. I\u2019ll send you a new email with a button that unlocks ' + copyFor(kind).opens + '.'
      : (fresh ? 'I sent a new confirm email to ' : 'I sent a confirm email to ') + inboxWho + '. Its button unlocks ' + copyFor(kind).opens + ' on any\u00a0device.';
    btn.hidden = !ask;
    mail.hidden = ask || !mail.getAttribute('href') || mail.getAttribute('href') === '#';
    inboxEl.querySelector('.vp-spam').hidden = ask;
    inboxEl.querySelector('[data-vp-confirmed]').hidden = ask || !pollToken;
    if (hosted) settle();
  }
  function resend() {
    var btn = inboxEl.querySelector('.vp-resend'), note = inboxEl.querySelector('#vpInboxNote'), title = inboxEl.querySelector('#vpInboxTitle');
    function say(m) { note.className = 'vp-error'; note.textContent = m; note.hidden = !m; }
    if (btn.disabled) return;
    btn.disabled = true; btn.classList.add('is-busy'); btn.setAttribute('aria-busy', 'true'); say('');
    fetch('/api/vault-resend', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ poll: pollToken }) })
      .then(function (r) { return r.json(); }).catch(function () { return { status: 'error' }; }).then(function (data) {
        btn.disabled = false; btn.classList.remove('is-busy'); btn.removeAttribute('aria-busy');
        if (data.status === 'open') { checkNow(true); return; }
        if (data.status === 'sent' || data.status === 'used') {
          funnelStep('resend', data.status, true);
          inboxView('sent', true); startPolling(); title.focus();
          if (data.status === 'used') { inboxEl.querySelector('#vpInboxDesc').innerHTML = 'I already sent a new confirm email to ' + inboxWho + '. Look for \u201cPlease confirm your email\u201d, or use a different address.'; if (hosted) settle(); }
          return;
        }
        funnelStep('resend', 'error', true);
        if (data.status === 'expired') { stopPolling(); backToForm('That took a while, so I need your email again.'); return; }
        say(data.status === 'slow' ? 'Too many tries. Wait a while, then try again.' : 'I couldn\u2019t send it just now. Try again in a moment.');
        btn.focus();
      });
  }
  function startPolling() {
    stopPolling();
    pollUntil = Date.now() + POLL_FOR;
    pollTimer = setTimeout(function tick() {
      if (Date.now() > pollUntil) { stopPolling(); return; }
      checkNow(false).then(function (wait) { if (pollToken && !unlocked) pollTimer = setTimeout(tick, wait ? POLL_EVERY * 2 : POLL_EVERY); });
    }, POLL_EVERY);
  }
  function stopPolling() { clearTimeout(pollTimer); pollTimer = null; }
  // Browsers slow timers in background tabs, so also check the moment someone comes back
  // (e.g. from confirming in Gmail), within the same 10 minutes.
  var lastReturnCheck = 0;
  function onReturn() {
    if (document.visibilityState !== 'visible' || !pollToken || unlocked || Date.now() > pollUntil) return;
    if (Date.now() - lastReturnCheck < 3000) return;
    lastReturnCheck = Date.now();
    checkNow(false);
  }
  document.addEventListener('visibilitychange', onReturn);
  window.addEventListener('focus', onReturn);
  function checkNow(byButton) {
    if (!pollToken) return Promise.resolve(false);
    var note = inboxEl.querySelector('#vpInboxNote'); note.className = 'vp-note';
    return fetch('/api/vault-status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ poll: pollToken, letter: letterPage || undefined })
    }).then(function (res) { return res.json(); }).then(function (data) {
      if (data.status === 'open') { stopPolling(); pollToken = null; directLetter = data.letter || null; unlock(kind === 'newsletter' ? 'you’re in 🎉 your letters are open.' : 'you’re in 🎉 the vault is open.'); return false; }
      if (byButton) {
        note.textContent = data.status === 'expired'
          ? 'This check timed out. Enter your email again and I’ll take another look.'
          : 'Not confirmed yet. It can take a few seconds after you click the button in the email.';
        note.hidden = false;
      }
      if (data.status === 'expired') stopPolling();
      return data.status === 'wait';
    }).catch(function () {
      if (byButton) { note.textContent = 'Couldn’t check just now. Try again in a moment.'; note.hidden = false; }
      return true;
    });
  }

  /* ── Unlock ───────────────────────────────────────────────── */
  function unlock(message) {
    var goTo = pendingNext;
    unlocked = true;
    remember();
    // They're already on the page they started from, so the "bring me back here" note isn't needed any more
    try {
      var next = JSON.parse(localStorage.getItem('em_vault_next') || 'null');
      if (next && next.p === location.pathname) localStorage.removeItem('em_vault_next');
    } catch (e) {}
    document.documentElement.classList.remove('vault-locked');
    document.querySelectorAll('[data-vault-gate]').forEach(function (el) { el.inert = false; });
    var cta = document.querySelector('.vault-gate-cta');
    if (cta) cta.remove();
    lastFocus = null;
    unhost();
    if (root && !root.hidden) close();
    // The server sent this browser its reader pass with the answer: a letter page adds the rest of the letter in place,
    // and a card click on Resources goes to its letter (the note shows after that page loads).
    if (letterPage) { openLetter(message, true, directLetter); return; }
    if (goTo && /^\/newsletters\//.test(goTo)) {
      try { sessionStorage.setItem('em_letter_toast', message || ''); sessionStorage.setItem('em_letter_reveal', '1'); localStorage.removeItem('em_vault_next'); } catch (e) {}
      location.href = goTo;
      return;
    }
    if (message) toast(message);
    document.dispatchEvent(new CustomEvent('vault:unlocked'));
    // A card click started this: take them straight to the page they wanted (this browser is remembered now)
    if (goTo && goTo !== location.pathname) { try { localStorage.removeItem('em_vault_next'); } catch (e) {} location.href = goTo; }
  }

  /* ── A letter page opens without a reload (her call, Dec 22, 2026) ──
     The page is fetched again with the reader pass, and only what comes after the opening is added, fading in where the
     placeholder lines were. Everything already on screen stays put, and so does the scroll. */
  // toTop: after typing an email they're down at the card, so glide up to the start of the letter (her call, Dec 22).
  // Returning browsers, let in by themselves, stay where they are.
  // direct: the rest of the letter, sent with the "yes". Only used when this browser didn't keep the reader pass (cookies are
  // blocked), so nobody hits a dead end; they're told how to be remembered, and nobody else sees that note.
  var directLetter = null;
  function openLetter(message, toTop, direct) {
    unlocked = true; remember();
    var root_ = document.documentElement, lock = document.getElementById('nlLock'), scrim = document.getElementById('nlScrim'), body = document.querySelector('.nl-body');
    var hadFocus = lock && lock.contains(document.activeElement) || document.activeElement === document.body && document.body.classList.contains('nl-focused');
    return fetch(location.pathname, { credentials: 'same-origin', cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error('letter ' + r.status); return r.text(); }).then(function (html) {
      var doc = new DOMParser().parseFromString(html, 'text/html'), full = doc.querySelector('.nl-body');
      var noCookie = doc.body.getAttribute('data-letter-open') !== '1' && !!direct;
      if (noCookie) { full = document.createElement('div'); full.innerHTML = direct; }
      else if (doc.body.getAttribute('data-letter-open') !== '1') full = null;
      if (!full || !lock) throw new Error('still locked');
      var have = body.children.length, next = Array.prototype.slice.call(full.children);
      for (var i = 0; i < have; i++) if (!next[i] || next[i].textContent !== body.children[i].textContent) throw new Error('opening differs');
      var first = null, y = window.scrollY;
      lock.style.top = lock.offsetTop + 'px';
      next.slice(have).forEach(function (el) { var n = document.importNode(el, true); n.classList.add('nl-in'); body.appendChild(n); first = first || n; });
      body.classList.remove('is-teaser');
      document.body.setAttribute('data-letter-open', '1');
      document.body.classList.remove('nl-focused');
      if (root_.classList.contains('nl-opening') && document.getElementById('nlUnlock')) document.getElementById('nlUnlock').remove(); // never shown to them, so it mustn't fade past
      lock.classList.add('is-leaving'); if (scrim) scrim.classList.add('is-leaving');
      setTimeout(function () { lock.remove(); if (scrim) scrim.remove(); }, 350);
      root_.classList.remove('nl-opening', 'vault-locked');
      if (window.scrollY !== y) window.scrollTo(0, y);
      if (location.search) history.replaceState(null, '', location.pathname);
      var title = document.querySelector('.nl-title'), target = toTop ? title : hadFocus ? first : null;
      if (target) { target.tabIndex = -1; target.style.outline = 'none'; target.focus({ preventScroll: true }); }
      if (toTop) window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      if (noCookie) { funnelStep('no-cookies'); toast((/^you/.test(message || '') ? 'you\u2019re in 🎉' : 'welcome back 👋') + ' turn on cookies for dandydesign.ca and I\u2019ll remember you next time.', true); }
      else if (message) toast(message);
      document.dispatchEvent(new CustomEvent('letter:opened', { detail: doc }));
    }).catch(function () {
      // Couldn't add it in place: load the page again, once
      try { if (sessionStorage.getItem('em_letter_retry')) { sessionStorage.removeItem('em_letter_retry'); root_.classList.remove('nl-opening'); unlocked = false; return; } sessionStorage.setItem('em_letter_retry', '1'); sessionStorage.setItem('em_letter_toast', message || ''); } catch (e) {}
      location.replace(location.pathname);
    });
  }
  // The locked letter freezes around the card at the end of the scroll, the way the vault page does
  function freezeLetter() {
    var lock = document.getElementById('nlLock'), card = document.getElementById('nlUnlock'), scrim = document.getElementById('nlScrim');
    if (!lock || !card || !scrim) return;
    var frame = 0;
    function draw() {
      frame = 0;
      if (unlocked || document.documentElement.classList.contains('nl-opening')) { document.body.classList.remove('nl-focused'); return; }
      lock.style.setProperty('--card-h', card.offsetHeight + 'px');
      var max = document.documentElement.scrollHeight - window.innerHeight, ramp = Math.min(280, max);
      var t = ramp > 0 ? Math.max(0, Math.min(1, (window.scrollY - (max - ramp)) / ramp)) : 0;
      scrim.style.opacity = t;
      document.body.classList.toggle('nl-focused', t > 0.3);
    }
    function queue() { if (!frame) frame = requestAnimationFrame(draw); }
    window.addEventListener('scroll', queue, { passive: true });
    window.addEventListener('resize', queue);
    if ('ResizeObserver' in window) new ResizeObserver(queue).observe(card); // fonts loading or an error message change its height
    new MutationObserver(queue).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    // Tabbing back to the menu or the back link clears the dimming, so focus is never hidden behind it
    document.addEventListener('focusin', function (e) { if (document.body.classList.contains('nl-focused') && !card.contains(e.target) && !e.target.closest('.vp, .pv-bar, [class*=toast]')) window.scrollTo(0, 0); });
    draw();
  }

  /* ── Toast (stay: no timer, for a note that asks them to do something; goes when they close it or scroll on to read): 6 s, pauses on hover or focus, ×, Esc ─────────── */
  function toast(message, stay) {
    var old = document.querySelector('.vp-toast');
    if (old) old.remove();
    var t = document.createElement('div');
    t.className = 'vp-toast' + (stay ? ' vp-toast--stay' : '');
    t.setAttribute('role', 'status');
    t.innerHTML = '<span></span><button type="button" class="vp-toast-x" aria-label="Dismiss"><svg viewBox="0 0 18 18" aria-hidden="true"><path d="M4 4l10 10M14 4 4 14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></button>';
    t.querySelector('span').textContent = message;
    document.body.appendChild(t);
    var left = 6000, started = Date.now(), timer;
    function dismiss() { clearTimeout(timer); document.removeEventListener('keydown', esc); window.removeEventListener('scroll', onScroll); t.classList.add('is-leaving'); setTimeout(function () { t.remove(); }, 200); }
    // stay: goes once they scroll down to read. Measured from the highest point reached, so the page's own glide up to the start never counts.
    var top = window.scrollY;
    function onScroll() { top = Math.min(top, window.scrollY); if (window.scrollY - top > 200) dismiss(); }
    if (stay) window.addEventListener('scroll', onScroll, { passive: true });
    function run() { started = Date.now(); if (!stay) timer = setTimeout(dismiss, left); }
    function pause() { clearTimeout(timer); left -= Date.now() - started; if (left < 1500) left = 1500; }
    function esc(e) { if (e.key === 'Escape' && (!root || root.hidden)) dismiss(); }
    t.addEventListener('mouseenter', pause); t.addEventListener('mouseleave', run);
    t.addEventListener('focusin', pause); t.addEventListener('focusout', run);
    t.querySelector('.vp-toast-x').addEventListener('click', dismiss);
    document.addEventListener('keydown', esc);
    run();
  }

  /* ── Faded preview on locked pages ────────────────────────── */
  function gate() {
    var gated = document.querySelectorAll('[data-vault-gate]');
    if (unlocked || !gated.length) return;
    gated.forEach(function (el) { el.inert = true; });
    var cta = document.createElement('div');
    cta.className = 'vault-gate-cta';
    cta.innerHTML = '<button type="button" class="vp-btn">' + spot().btn + '</button>';
    cta.querySelector('button').addEventListener('click', open);
    // data-vault-swap: a locked control (e.g. the skill download) that the unlock button replaces in place.
    var swap = document.querySelector('[data-vault-swap]');
    if (swap) { cta.classList.add('vault-gate-cta--swap'); swap.parentNode.insertBefore(cta, swap); }
    else { var last = gated[gated.length - 1]; last.parentNode.insertBefore(cta, last.nextSibling); }
  }

  function init() {
    try { var lt = sessionStorage.getItem('em_letter_toast'); if (lt !== null) { sessionStorage.removeItem('em_letter_toast'); if (lt && unlocked) toast(lt); } } catch (e) {}
    if (letterPage) {
      // A browser that unlocked the vault before the letters' real lock opens them straight away (her call, Dec 22,
      // 2026): the invisible Cloudflare check, then /api/letter-pass gives the reader pass and the rest of the
      // letter fades in. Once per tab, so a browser that won't keep the cookie isn't stuck reloading; if it fails, the card shows.
      var tried = false; try { tried = sessionStorage.getItem('em_letter_pass_tried') === '1'; } catch (e) {}
      if (!unlocked && hadVaultNote && !tried) {
        try { sessionStorage.setItem('em_letter_pass_tried', '1'); } catch (e) {}
        document.documentElement.classList.add('nl-opening'); // usually already set before first paint (letter.js)
        var giveUp = function () { document.documentElement.classList.remove('nl-opening'); };
        build(); loadTurnstile();
        // One try, at most 5 seconds: if Cloudflare isn't sure, the email card shows instead of a long wait
        ((/^error/.test(tsState)) ? Promise.resolve(null) : waitForToken(5000)).then(function (t) {
          if (!t) return giveUp();
          return fetch('/api/letter-pass', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: t, letter: letterPage }) })
            .then(function (r) { if (!r.ok) return giveUp(); return r.json().then(function (d) { return openLetter('welcome back 👋 your letters are open.', false, d.letter); }); });
        }).catch(giveUp);
      }
      // The unlock card holds its own field (her pick, Dec 22, 2026): the same Kit check as the popup, which then shows
      // "check your inbox" or lets them straight in. Funnel steps use the way in "newsletters", like the signup card.
      var form = document.getElementById('nlUnlockForm');
      if (form && !unlocked) {
        freezeLetter();
        var input = document.getElementById('nlUnlockEmail'), err = document.getElementById('nlUnlockError');
        var opts = { kind: 'newsletter', title: document.body.getAttribute('data-letter-title') || '', date: document.body.getAttribute('data-letter-date') || '' };
        var setErr = function (m) { err.innerHTML = m; err.hidden = !m; input.setAttribute('aria-invalid', m ? 'true' : 'false'); };
        // The page was just loaded again because the letter wouldn't open (openLetter's one retry) and it's still locked:
        // almost always a browser that refuses cookies. Say so, rather than showing the same card with no reason.
        try { if (sessionStorage.getItem('em_letter_retry')) { sessionStorage.removeItem('em_letter_retry'); setErr("This letter couldn't open. Your browser may be blocking cookies. Allow them for dandydesign.ca, then try again."); input.focus(); } } catch (e) {}
        var started = function () { funnelStep('ask-seen', 'newsletters'); funnelStep('field-start', 'newsletters'); };
        input.addEventListener('input', function () { setErr(''); started(); });
        input.addEventListener('pointerdown', started);
        input.addEventListener('focus', function () { build(); loadTurnstile(); }, { once: true }); // the bot check gets a head start
        var seenTimer = 0;
        if ('IntersectionObserver' in window) new IntersectionObserver(function (en) { en.forEach(function (x) {
          clearTimeout(seenTimer);
          if (x.isIntersecting) seenTimer = setTimeout(function () { funnelStep('ask-seen', 'newsletters'); }, 1000);
        }); }, { threshold: 0.6 }).observe(document.getElementById('nlUnlock'));
        form.addEventListener('submit', function (e) {
          e.preventDefault();
          var email = input.value.trim();
          if (!EMAIL_RE.test(email)) { setErr('Please enter a valid email address.'); input.focus(); return; }
          setErr('');
          submitInline(email, { host: document.getElementById('nlUnlock'), form: form, error: setErr, kind: 'newsletter', title: opts.title, date: opts.date });
        });
      }
      return; // letter pages have no Vault gate and never open the popup by themselves
    }
    if (arrivedWithKey) toast('you\u2019re in 🎉 the vault is open.');
    if (!unlocked && (document.querySelector('[data-vault-gate]') || document.body.hasAttribute('data-vault-autoopen'))) funnelStep('locked-view');
    gate();
    if (!unlocked && document.body.hasAttribute('data-vault-autoopen')) open();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();

  // An email typed into a card on the page: a letter's unlock card, the locked vault's card or the newsletter signup.
  // The same check as the popup, with the progress, errors and next step in the card. Never a popup on top (Emilie, Dec 23, 2026).
  // ui: { host: the card, form, error(message), kind?, title?, date? }
  function submitInline(email, ui) {
    if (unlocked) return;
    build(); setKind(ui); loadTurnstile();
    var btn = ui.form.querySelector('.vp-btn');
    if (!btn.querySelector('.vp-spinner')) {
      var label = btn.textContent;
      btn.innerHTML = '<span class="vp-btn-text"></span><span class="vp-spinner" aria-hidden="true"></span>'; btn.firstChild.textContent = label;
    }
    root.querySelector('#vpEmail').value = email;
    pendingNext = letterPage ? safeNext(location.pathname) : null;
    inline = {
      host: ui.host, form: ui.form,
      error: function (m) { ui.error(m); if (m) ui.form.querySelector('.vp-input').focus(); settle(); },
      busy: function (on) { btn.disabled = on; btn.classList.toggle('is-busy', on); btn.setAttribute('aria-busy', on ? 'true' : 'false'); }
    };
    onSubmit({ preventDefault: function () {} });
  }

  window.Vault = {
    openLetter: openLetter,
    isUnlocked: function () { return unlocked; },
    open: open,
    submitInline: submitInline,
    validEmail: function (v) { return EMAIL_RE.test(v); },
    step: funnelStep, // Resources' own funnel steps: the locked view, the band seen, the band's field
    close: close,
    unlock: unlock,
    toast: toast,
    letters: lettersHtml // the letter-sheet picture, for the newsletters area's featured card
  };
})();
