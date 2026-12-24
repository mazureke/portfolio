// First-party analytics for dandydesign.ca (stage 1). Sends to /api/analytics/collect.
// No cookies and no fingerprinting. A "visitor" is a tab session: a random ID kept in sessionStorage
// that rotates after 30 minutes without real activity. Records page views (active time, max scroll),
// named link clicks (a label plus a hostname or a same-site path), the first external referrer hostname
// and allowlisted utm_source / utm_campaign, how many days this browser has visited and when it was last here, plus Vault funnel steps (window.emq, from vault.js and Resources:
// which step, which way in, which outcome). Never reads what people type.
//
// Turned off by: Do Not Track or Global Privacy Control, or visiting any page with ?analytics=off
// (remembered in this browser; ?analytics=on turns it back on). Emilie uses that to skip her own visits.
(function () {
  'use strict';

  var ENDPOINT = '/api/analytics/collect';
  var IDLE_CAP = 30000;            // credit time only within 30 s of the last real activity
  var SESSION_TIMEOUT = 30 * 60000; // rotate the tab session after 30 min without real activity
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
    value = String(value).trim().toLowerCase();
    return /^[a-z0-9_.-]{1,40}$/.test(value) ? value : null;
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

  function startSession(isLanding) {
    var ref = null, us = null, uc = null;
    if (isLanding) {
      try {
        if (document.referrer) {
          var r = new URL(document.referrer);
          if (r.host !== location.host) ref = r.hostname;
        }
      } catch (e) {}
      try {
        us = tag(LANDING_TAGS.source);
        uc = tag(LANDING_TAGS.campaign);
      } catch (e) {}
    }
    var note = dayNote();
    var s = { sid: newId(), last: Date.now(), ref: ref, us: us, uc: uc, vn: note && note.n, vp: note && note.p };
    writeSession(s);
    return s;
  }

  var session = readSession();
  if (!session || !session.sid || Date.now() - (session.last || 0) > SESSION_TIMEOUT) session = startSession(true);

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
    if (!force && ms === sent.active && maxScroll === sent.scroll) return;
    sent = { active: ms, scroll: maxScroll };
    // Keep one snapshot per page event in the queue (they are cumulative).
    for (var i = queue.length - 1; i >= 0; i--) if (queue[i].id === page) queue.splice(i, 1);
    queue.push({ id: page, kind: 'page', path: path, activeMs: ms, scroll: maxScroll });
  }

  function flush() {
    if (!queue.length) return;
    var batch = queue.splice(0, MAX_QUEUE);
    var body = JSON.stringify({
      v: 1, sid: session.sid, ref: session.ref, us: session.us, uc: session.uc, vn: session.vn || null, vp: session.vp || null, it: interacted, events: batch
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
    // After 30 minutes without real activity, this is a new visit: close the old page, start fresh.
    if (Date.now() - session.last > SESSION_TIMEOUT) {
      pageSnapshot(false);
      flush();
      session = startSession(false);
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
    window.addEventListener('pagehide', function () { pageSnapshot(false); flush(); });
    // Back/forward cache: the same page view continues, but the time away is never credited.
    window.addEventListener('pageshow', function (e) {
      if (!e.persisted) return;
      if (Date.now() - session.last > SESSION_TIMEOUT) { session = startSession(false); newPage(); interacted = false; }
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
    if (window.requestIdleCallback) requestIdleCallback(start, { timeout: 2000 });
    else setTimeout(start, 200);
  }
  if (document.readyState === 'complete') whenIdle();
  else window.addEventListener('load', whenIdle, { once: true });
})();
