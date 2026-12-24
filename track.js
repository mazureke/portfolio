// First-party analytics for dandydesign.ca (stage 1). Sends to /api/analytics/collect.
// No cookies and no fingerprinting. A "visitor" is a tab session: a random ID kept in sessionStorage
// that rotates when someone comes back to an old tab on a later day. Records page views (active time, max scroll),
// named link clicks (a label plus a hostname or a same-site path), the first external referrer hostname
// and allowlisted utm_source / utm_campaign, how many days this browser has visited and when it was last here,
// the last known source (when a visit has none of its own), plus Vault funnel steps (window.emq, from vault.js and Resources:
// which step, which way in, which outcome). Never reads what people type.
//
// Turned off by: Do Not Track or Global Privacy Control, or visiting any page with ?analytics=off
// (remembered in this browser; ?analytics=on turns it back on). Emilie uses that to skip her own visits.
(function () {
  'use strict';

  var ENDPOINT = '/api/analytics/collect';
  var IDLE_CAP = 30000;            // credit time only within 30 s of the last real activity
  var SESSION_TIMEOUT = 30 * 60000; // away this long AND into a new day (Alberta Time): a new visit
  var HEARTBEAT = 15000;
  var MAX_QUEUE = 50;

  // ---------- link tags ----------
  // Read the tags from a /go link, then take them out of the address bar for everyone (counted or not),
  // so a visitor who copies the link and shares it doesn't credit that visit to LinkedIn too.
  var LANDING_TAGS = { source: null, campaign: null };
  try {
    var lq = new URLSearchParams(location.search), dropped = false;
    LANDING_TAGS.source = lq.get('utm_source'); LANDING_TAGS.campaign = lq.get('utm_campaign');
    ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'].forEach(function (k) {
      if (lq.has(k)) { lq.delete(k); dropped = true; }
    });
    if (dropped && window.history && history.replaceState) {
      var rest = lq.toString();
      history.replaceState(history.state, '', location.pathname + (rest ? '?' + rest : '') + location.hash);
    }
  } catch (e) {}

  // ---------- opt-out ----------
  function storage(kind) { try { return window[kind]; } catch (e) { return null; } }
  var local = storage('localStorage');
  var tab = storage('sessionStorage');

  try {
    var flag = new URLSearchParams(location.search).get('analytics');
    if (flag === 'off' && local) local.setItem('em_analytics_off', '1');
    if (flag === 'on' && local) local.removeItem('em_analytics_off');
    if (flag === 'on') {
      document.cookie = 'em_skip=; Path=/; Max-Age=0';
      document.cookie = 'em_skip=; Path=/; Max-Age=0; Domain=dandydesign.ca';
    }
  } catch (e) {}

  var dnt = navigator.doNotTrack === '1' || window.doNotTrack === '1' || navigator.globalPrivacyControl === true;
  var off = false;
  try { off = local && local.getItem('em_analytics_off') === '1'; } catch (e) {}
  var skipped = /(^|;\s*)em_skip=1(;|$)/.test(document.cookie); // set when Emilie signs in to backstage
  if (skipped) {
    off = true;
    // Only Emilie's browsers have this cookie: a small tag so she can see at a glance that she isn't counted.
    try {
      var tag = document.createElement('p');
      tag.className = 'em-skip-tag';
      tag.textContent = 'not counted';
      tag.title = 'Your visits in this browser are left out of your site analytics.';
      (document.querySelector('main') || document.body).appendChild(tag);
    } catch (e) {}
  }
  if (dnt || off) return;
  if (/^\/analytics(\/|$)/.test(location.pathname)) return; // never track the private dashboard

  // ---------- ids and session ----------
  function newId() {
    var bytes = new Uint8Array(16);
    (window.crypto || window.msCrypto).getRandomValues(bytes);
    var s = '';
    for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  var KEY = 'em_a';
  var memorySession = null; // used when sessionStorage is unavailable

  function readSession() {
    if (!tab) return memorySession;
    try { return JSON.parse(tab.getItem(KEY) || 'null'); } catch (e) { return null; }
  }
  function writeSession(s) {
    memorySession = s;
    if (tab) { try { tab.setItem(KEY, JSON.stringify(s)); } catch (e) {} }
  }

  function tag(value) {
    if (!value) return null;
    // Kit's email tags hold the subject line, spaces and all: fold them the way the server does (cleanTag in
    // api/_analytics.js) instead of dropping them, or backstage can't tell which letter it was (Dec 24, 2026).
    value = String(value).trim().toLowerCase().replace(/[^a-z0-9_.-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 120).replace(/-+$/, '');
    return value || null;
  }

  // People coming back (Emilie's yes, Dec 24, 2026). The browser keeps a small note, never an ID: the last day it was here
  // and how many different days it has visited. The first visit of a day carries what the note said, which is enough to
  // count each returning browser once in any period (BACK in api/analytics/report.js) without telling visits apart by
  // person. Days are Alberta days. A note older than a year is ignored, like the visits themselves.
  var NOTE = 'em_days';
  function dayNote() {
    if (!local) return null;
    try {
      var today = new Date(Date.now() - 6 * 3600000).toISOString().slice(0, 10); // UTC-6 all year
      var was = JSON.parse(local.getItem(NOTE) || 'null'), ok = was && /^\d{4}-\d{2}-\d{2}$/.test(was.d) && was.n > 0;
      if (ok && was.d === today) return null; // already counted today
      var age = ok ? (Date.parse(today) - Date.parse(was.d)) / 86400000 : 0;
      if (!ok || !(age > 0 && age <= 365)) was = null;
      var n = was ? Math.min(was.n + 1, 366) : 1;
      local.setItem(NOTE, JSON.stringify({ d: today, n: n }));
      return { n: n, p: was ? was.d : null };
    } catch (e) { return null; }
  }

  // The last source this browser came from (Emilie's yes, Dec 24, 2026), so someone who comes back by typing the address or
  // from a bookmark isn't "unknown". Only the source, never an ID: { s, c } the link's tag, r the site, v the vault link, t
  // when. Kept 90 days (Google Analytics looks back as far), then ignored.
  var FROM = 'em_from', FROM_DAYS = 90;
  function lastSource() {
    try {
      var f = JSON.parse((local && local.getItem(FROM)) || 'null');
      return f && f.t > 0 && Date.now() - f.t >= 0 && Date.now() - f.t < FROM_DAYS * 86400000 ? f : null;
    } catch (e) { return null; }
  }
  function beenHere() { try { return Boolean(local && (local.getItem(NOTE) || local.getItem(FROM))); } catch (e) { return false; } }

  // Where a visit started. A new visit reads it from the page's tags and referrer; someone coming back to an old tab
  // keeps the source they first came from. via is a clue for when the browser gives neither (fixed words only):
  //   'own-site'    this tab was opened from another of her pages: part of a visit already counted, never a new one
  //   'vault-link'  an untagged ?key= link, like the ones in letters sent before Dec 20, 2026 (vault.js spots it)
  function startSession(from) {
    var ref = null, us = null, uc = null, via = null;
    if (from) { ref = from.ref || null; us = from.us || null; uc = from.uc || null; via = from.via || null; }
    else {
      us = tag(LANDING_TAGS.source);
      uc = tag(LANDING_TAGS.campaign);
      try {
        if (document.referrer) {
          var r = new URL(document.referrer);
          if (r.host !== location.host && !/^(www\.|subscribe\.)?dandydesign\.ca$/.test(r.hostname)) ref = r.hostname;
          else if (!us) via = 'own-site';
        }
      } catch (e) {}
      if (!us && !ref && !via && window.emVaultLink === true) via = 'vault-link';
    }
    var bk = from ? true : beenHere(), was = null; // read before the notes below are written
    if (!from && (us || ref || via === 'vault-link')) {
      try { if (local) local.setItem(FROM, JSON.stringify({ s: us, c: uc, r: ref, v: via, t: Date.now() })); } catch (e) {}
    } else if (!us && !ref && !via) was = lastSource();
    var note = dayNote();
    var s = { sid: newId(), last: Date.now(), ref: ref, us: us, uc: uc, via: via, vn: note && note.n, vp: note && note.p,
      bk: bk, fs: was && was.s, fc: was && was.c, fr: was && was.r, fv: was && was.v };
    writeSession(s);
    return s;
  }

  // Coming back to a tab later the same day is still the same visit (Emilie, Dec 24, 2026: it used to count as a second
  // person with no source). A tab left open into another day starts a new visit.
  function albertaDay(t) { return Math.floor((t - 6 * 3600000) / 86400000); } // UTC-6 all year
  function isStale(s) {
    var last = s.last || 0, now = Date.now();
    return now - last > SESSION_TIMEOUT && albertaDay(last) !== albertaDay(now);
  }

  var session = readSession(), isNew = !session || !session.sid;
  if (isNew) session = startSession(null);
  else if (isStale(session)) session = startSession(session);

  // A tab opened from another of her pages asks the tabs already open which visit it belongs to and joins it, so one
  // person with two tabs is one visit. Nothing is stored: the ID still only lives in open tabs. If no tab answers
  // (it was closed, or a phone put it to sleep) the visit stays marked 'own-site' and backstage doesn't count it again.
  var channel = null;
  function openChannel() {
    if (channel || !window.BroadcastChannel) return;
    try { channel = new BroadcastChannel('em_a'); } catch (e) { channel = null; return; }
    channel.onmessage = function (e) {
      var m = e.data;
      if (!m || !m.ask || m.ask === session.sid || session.via === 'own-site') return;
      channel.postMessage({ to: m.ask, path: location.pathname,
        s: { sid: session.sid, last: session.last, ref: session.ref, us: session.us, uc: session.uc, via: session.via, vn: session.vn, vp: session.vp,
          bk: session.bk, fs: session.fs, fc: session.fc, fr: session.fr, fv: session.fv } });
    };
  }
  function closeChannel() { if (channel) { channel.close(); channel = null; } } // an open channel can stop the back/forward cache
  function joinVisit(done) {
    openChannel();
    if (!channel || !isNew || session.via !== 'own-site') return done();
    var mine = session.sid, answer = channel.onmessage, from = '', best = null;
    try { from = new URL(document.referrer).pathname; } catch (e) {}
    channel.onmessage = function (e) {
      var m = e.data;
      if (!m || m.to !== mine || !m.s || !/^[A-Za-z0-9_-]{16,64}$/.test(m.s.sid || '')) return;
      m.match = m.path === from; // the tab they clicked in, else the one used last
      if (!best || (m.match && !best.match) || (m.match === best.match && m.s.last > best.s.last)) best = m;
    };
    channel.postMessage({ ask: mine });
    setTimeout(function () {
      if (channel) channel.onmessage = answer;
      if (best) { session = best.s; session.last = Date.now(); writeSession(session); }
      done();
    }, 200);
  }

  var lastWrite = 0;
  function touchSession(now) {
    if (now - lastWrite < 5000) return;
    lastWrite = now;
    session.last = Date.now();
    writeSession(session);
  }

  // ---------- page view and active time ----------
  var path = location.pathname;
  var page, active, checkpoint, lastActivity, maxScroll, sent, interacted = false;
  var clock = function () { return (window.performance && performance.now) ? performance.now() : Date.now(); };

  function newPage() {
    page = newId();
    active = 0;
    checkpoint = clock();
    lastActivity = checkpoint; // a quiet reader gets the same 30 s grace on arrival
    maxScroll = 0;
    sent = { active: -1, scroll: -1 };
    measureScroll();
  }

  function counting() {
    return document.visibilityState === 'visible' && document.hasFocus();
  }
  var wasCounting = false;

  function tally() {
    var now = clock();
    if (wasCounting) {
      var end = Math.min(now, lastActivity + IDLE_CAP);
      if (end > checkpoint) active += end - checkpoint;
    }
    checkpoint = now;
    wasCounting = counting();
  }

  function measureScroll() {
    var doc = document.documentElement;
    var height = Math.max(doc.scrollHeight, document.body ? document.body.scrollHeight : 0);
    var seen = (window.scrollY || doc.scrollTop || 0) + window.innerHeight;
    var pct = height > 0 ? Math.min(100, Math.round(seen / height * 100)) : 100;
    if (pct > maxScroll) maxScroll = pct;
  }

  // ---------- sending ----------
  var queue = [];

  function pageSnapshot(force) {
    tally();
    var ms = Math.round(active);
    if (!force && ms === sent.active && maxScroll === sent.scroll && interacted === sent.it) return; // a scroll or tap on its own is news too
    sent = { active: ms, scroll: maxScroll, it: interacted };
    // Keep one snapshot per page event in the queue (they are cumulative).
    for (var i = queue.length - 1; i >= 0; i--) if (queue[i].id === page) queue.splice(i, 1);
    queue.push({ id: page, kind: 'page', path: path, activeMs: ms, scroll: maxScroll });
  }

  function flush() {
    if (!queue.length) return;
    var batch = queue.splice(0, MAX_QUEUE);
    var body = JSON.stringify({
      v: 1, sid: session.sid, ref: session.ref, us: session.us, uc: session.uc, vn: session.vn || null, vp: session.vp || null, via: session.via || null,
      bk: session.bk, fs: session.fs || null, fc: session.fc || null, fr: session.fr || null, fv: session.fv || null, wd: navigator.webdriver === true,
      it: interacted, events: batch
    });
    var ok = false;
    try {
      if (navigator.sendBeacon) ok = navigator.sendBeacon(ENDPOINT, new Blob([body], { type: 'text/plain;charset=UTF-8' }));
    } catch (e) { ok = false; }
    if (!ok && window.fetch) {
      try {
        fetch(ENDPOINT, { method: 'POST', body: body, keepalive: true, credentials: 'same-origin',
          headers: { 'Content-Type': 'text/plain;charset=UTF-8' } }).catch(function () {});
      } catch (e) {}
    }
  }

  // ---------- activity ----------
  function activity(real) {
    var now = clock();
    // Back in a tab left open since another day: close the old page, start a new visit.
    if (isStale(session)) {
      pageSnapshot(false);
      flush();
      session = startSession(session);
      newPage();
      interacted = false;
      pageSnapshot(true);
    }
    tally();
    lastActivity = now;
    if (real) interacted = true;
    touchSession(now);
  }

  var lastMove = 0;
  function onMove() {
    var now = clock();
    if (now - lastMove < 1000) return;
    lastMove = now;
    activity(false);
  }
  function onScroll() { measureScroll(); onMove(); interacted = true; }

  // ---------- clicks ----------
  function slug(text) {
    return String(text || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  }

  function nameIn(el, selector) {
    var n = el.querySelector(selector);
    return n ? slug(n.textContent) : '';
  }

  // A label from where the link sits on the page. data-analytics on the link or a parent wins.
  function labelFor(a) {
    var named = a.closest('[data-analytics]');
    if (named) return named.getAttribute('data-analytics');
    var card;
    if ((card = a.closest('.res-card'))) {
      var kind = card.classList.contains('res-card--vault') ? 'vault-card' : 'tool-card';
      return kind + ':' + (nameIn(card, '.res-card-name') || 'unnamed');
    }
    if ((card = a.closest('.sk-card'))) return 'skill-card:' + (nameIn(card, 'h3') || 'unnamed');
    if (a.closest('.pf-card')) return 'portfolio';
    if (a.closest('.work-card')) return 'case-study';
    if (a.closest('.di-sticky')) return 'desk-sticky';
    if (a.closest('.next')) return 'next-case-study';
    if (a.closest('.nav')) return 'menu';
    if (a.closest('footer')) return 'footer';
    return 'link';
  }

  function onClick(e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a) return;
    var url;
    try { url = new URL(a.getAttribute('href'), location.href); } catch (err) { return; }
    var label = labelFor(a);
    if (!/^[a-z0-9][a-z0-9:_.-]{0,79}$/.test(label)) label = 'link';
    var event = { id: newId(), kind: 'click', path: path, label: label };
    if (label === 'link' && /\.(pdf|zip)$/i.test(url.pathname)) label = event.label = 'download';
    if (url.protocol === 'mailto:') {
      event.label = label === 'link' ? 'email' : label + ':email';
    } else if (url.protocol === 'http:' || url.protocol === 'https:') {
      if (url.host !== location.host) event.host = url.hostname;
      else if (url.pathname === location.pathname && url.hash) return; // same-page jump link
      else event.to = url.pathname;
    } else {
      return;
    }
    activity(true);
    pageSnapshot(false);
    queue.push(event);
    if (queue.length > MAX_QUEUE) queue.splice(0, queue.length - MAX_QUEUE);
    flush(); // now, in case the click leaves the page
  }

  // ---------- Vault funnel steps ----------
  // vault.js and Resources push { label, target } onto window.emq (a plain array until this script starts,
  // so nothing is lost if a step happens first). Labels and targets are fixed words, never typed text.
  function onStep(step) {
    if (!step || typeof step.label !== 'string') return;
    activity(false);
    pageSnapshot(false);
    // kind 'search' (the newsletters search, Dec 21, 2026): only that a search happened and whether it found anything
    var ev = { id: newId(), kind: step.kind === 'search' ? 'search' : 'vault', path: path, label: step.label };
    if (typeof step.target === 'string') ev.target = step.target;
    queue.push(ev);
    if (queue.length > MAX_QUEUE) queue.splice(0, queue.length - MAX_QUEUE);
    flush();
  }
  function drainSteps() {
    var waiting = Array.isArray(window.emq) ? window.emq : [];
    window.emq = { push: function (step) { onStep(step); return 0; } };
    waiting.forEach(onStep);
  }

  // ---------- lifecycle ----------
  function onVisibility() {
    if (document.visibilityState === 'hidden') {
      pageSnapshot(false);
      flush();
    } else {
      tally();                 // closes the hidden gap without crediting it
      lastActivity = clock();  // coming back counts as a fresh look
    }
  }
  function onFocusChange() { tally(); if (counting()) lastActivity = clock(); }

  function start() {
    newPage();
    wasCounting = counting();
    touchSession(clock()); // opening a page counts as activity for the session timeout
    pageSnapshot(true);
    flush();
    drainSteps();

    document.addEventListener('click', onClick, true);
    document.addEventListener('keydown', function () { activity(true); }, { passive: true });
    document.addEventListener('pointerdown', function () { activity(true); }, { passive: true });
    document.addEventListener('touchstart', function () { activity(true); }, { passive: true });
    document.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('scroll', onScroll, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onFocusChange);
    window.addEventListener('blur', onFocusChange);
    window.addEventListener('pagehide', function () { pageSnapshot(false); flush(); closeChannel(); });
    // Back/forward cache: the same page view continues, but the time away is never credited.
    window.addEventListener('pageshow', function (e) {
      if (!e.persisted) return;
      openChannel();
      if (isStale(session)) { session = startSession(session); newPage(); interacted = false; }
      checkpoint = clock();
      lastActivity = checkpoint;
      wasCounting = counting();
      pageSnapshot(true);
      flush();
    });
    setInterval(function () { pageSnapshot(false); flush(); }, HEARTBEAT);
  }

  // Wait until the page has loaded so tracking never competes with the content.
  function whenIdle() {
    var go = function () { joinVisit(start); };
    if (window.requestIdleCallback) requestIdleCallback(go, { timeout: 2000 });
    else setTimeout(go, 200);
  }
  if (document.readyState === 'complete') whenIdle();
  else window.addEventListener('load', whenIdle, { once: true });
})();
