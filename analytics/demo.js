/* Sample data for reviewing backstage's layout on staging only (/analytics?demo=1).
   Made-up numbers shaped like api/analytics/report.js's answer. The live backstage never loads this file:
   analytics/index.html ignores ?demo on dandydesign.ca hosts. */
(function () {
  var TZ_TODAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Edmonton', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  function addDays(ymd, n) { var d = new Date(ymd + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  // Repeatable "random" numbers, so the sample looks the same on every reload.
  var seed = 42;
  function rand() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
  function around(base, spread) { return Math.max(0, Math.round(base + (rand() - 0.5) * 2 * spread)); }
  function day(i, scale) {
    var weekday = new Date(addDays(TZ_TODAY, i) + 'T12:00:00Z').getUTCDay(), quiet = weekday === 0 || weekday === 6 ? 0.6 : 1;
    var v = around(11 * quiet * scale, 4);
    return { visitors: v, views: around(v * 2.1, 3), vaultVisitors: around(v * 0.5, 2), resourceClicks: around(v * 0.3, 2) };
  }
  function sum(list, k) { return list.reduce(function (a, b) { return a + b[k]; }, 0); }

  // The same windows as report.js's periodWindow (the earlier period is only used for the sample's numbers).
  function windowFor(key, from, to, today) {
    var first = function (x) { return x.slice(0, 8) + '01'; }, oldest = addDays(today, -364), start, end;
    if (key === 'today') start = end = today;
    else if (key === 'yesterday') start = end = addDays(today, -1);
    else if (key === '30') { start = addDays(today, -29); end = today; }
    else if (key === '365') { start = oldest; end = today; }
    else if (key === 'mtd') { start = first(today); end = today; }
    else if (key === 'lastmonth') { end = addDays(first(today), -1); start = first(end); }
    else if (key === 'ytd') { start = today.slice(0, 4) + '-01-01'; end = today; }
    else if (key === 'all') { start = addDays(today, -60); end = today; } // the sample "began counting" 61 days ago
    else if (key === 'custom' && from && to) { start = from < to ? from : to; end = from < to ? to : from; if (end > today) end = today; if (start < oldest) start = oldest; }
    else { start = addDays(today, -6); end = today; }
    var days = Math.round((new Date(end + 'T12:00:00Z') - new Date(start + 'T12:00:00Z')) / 864e5) + 1;
    return { start: start, end: end, days: days, live: end === today, prevStart: addDays(start, -days) };
  }

  window.bsDemo = function (period, traffic, from, to) {
    var today = TZ_TODAY, w = windowFor(String(period), from, to, today);
    period = { '0': 'today', '1': 'yesterday' }[period] || String(period);
    seed = 42 + w.days;
    var live = w.live, span = w.days, start = w.start, prevStart = w.prevStart;
    var clock = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Edmonton', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());
    var nowHour = Number(clock.slice(0, 2));
    var buckets = [];
    if (span === 1) {
      for (var h = 0; h < (live ? nowHour + 1 : 24); h++) {
        var f = h < 6 ? 0.1 : h < 9 ? 0.6 : h < 18 ? 1.3 : 0.7;
        var c = { visitors: around(2 * f, 1), views: 0, vaultVisitors: 0, resourceClicks: 0 };
        c.views = around(c.visitors * 2, 1); c.vaultVisitors = around(c.visitors * 0.5, 1); c.resourceClicks = around(c.visitors * 0.3, 1);
        var p = { visitors: around(1.8 * f, 1), views: 0, vaultVisitors: 0, resourceClicks: 0 };
        p.views = around(p.visitors * 2, 1); p.vaultVisitors = around(p.visitors * 0.5, 1); p.resourceClicks = around(p.visitors * 0.3, 1);
        buckets.push(Object.assign({ key: String(h), prev: p, partial: live && h === nowHour || undefined }, c));
      }
    } else {
      for (var i = 0; i < span; i++) {
        var growth = 0.8 + 0.4 * i / span;
        var b = Object.assign({ key: addDays(start, i), prevKey: addDays(prevStart, i), prev: day(i - span, 0.85) }, day(i, growth));
        if (live && i === span - 1) { b.partial = true; ['visitors', 'views', 'vaultVisitors', 'resourceClicks'].forEach(function (k) { b[k] = Math.round(b[k] * nowHour / 24); }); } // today so far
        buckets.push(b);
      }
    }
    var keys = ['visitors', 'views', 'vaultVisitors', 'resourceClicks'];
    var cur = {}, prev = {};
    keys.forEach(function (k) { cur[k] = sum(buckets, k); prev[k] = sum(buckets.map(function (b) { return b.prev; }), k); });
    var scale = span / 7;
    cur.hiring = Math.round(2 * scale); prev.hiring = Math.round(1 * scale);
    // every list adds up to its number in the top row, whatever the period (rows that come out at 0 drop off)
    function fit(list, total) {
      var all = sum(list, 'n'), at = 0, done = 0;
      list.forEach(function (x) { at += x.n; var to = Math.round(at / all * total); x.n = to - done; done = to; });
      return list.filter(function (x) { return x.n > 0; }).sort(function (a, b) { return b.n - a.n; });
    }
    var reached = Math.round(cur.vaultVisitors * 0.8), saw = Math.round(reached * 0.74), started = Math.round(saw * 0.39),
      submitted = Math.round(started * 0.78), gotNew = Math.round(submitted * 0.67), gotExisting = Math.round(submitted * 0.22);
    var n = function (x) { return x; };
    var details = fit([
        { name: 'unknown \u00b7 unknown', n: n(17) }, { name: 'LinkedIn \u00b7 featured: free resources', code: 'go/linkedin-featured-newsletter', n: n(16) },
        { name: 'LinkedIn \u00b7 contact: portfolio', code: 'go/linkedin-contact-portfolio', n: n(12) }, { name: 'LinkedIn \u00b7 other LinkedIn links', n: n(6) },
        { name: 'search \u00b7 Google search', n: n(6) }, { name: 'email \u00b7 letter: Sample letter about portfolios', n: n(4) },
        { name: 'search \u00b7 Bing search', n: n(3) }, { name: 'other sites \u00b7 uxdesign.cc', n: n(3) }
      ], cur.visitors);
    // each group is the sum of the links inside it
    var groups = {}; details.forEach(function (x) { var g = x.name.split(' \u00b7 ')[0]; groups[g] = (groups[g] || 0) + x.n; });
    var channels = Object.keys(groups).map(function (g) { return { name: g, n: groups[g] }; }).sort(function (a, b) { return b.n - a.n; });
    return {
      env: 'preview', traffic: traffic || 'people', period: period, today: today, start: start, prevStart: prevStart, days: span,
      lastDay: w.end, live: live, asOf: live ? clock : null,
      timezone: 'Alberta Time', firstDay: addDays(today, -60), previousComplete: period !== 'all',
      current: cur, previous: prev, todaySoFar: { visitors: 6, views: 13, vaultVisitors: 3, resourceClicks: 2, hiring: 0 },
      chart: { unit: span === 1 ? 'hour' : 'day', buckets: buckets },
      resources: fit([
        { key: 'portfolio:/ux-portfolios', n: n(14) }, { key: 'vault-card:50-ux-portfolios-for-inspiration', n: n(11) },
        { key: 'skill-card:ux-case-study-to-presentation', n: n(9) }, { key: 'vault-card:ux-storytelling-guide', n: n(6) },
        { key: 'vault-card:figma-resume-to-readable-pdf', n: n(4) }, { key: 'vault-card:typewolf', n: n(2) }
      ], cur.resourceClicks),
      channels: channels, sourceDetails: details,
      pages: fit([
        { path: '/', n: n(41), avg_ms: 38000, avg_scroll: 55, pct_end: 22 }, { path: '/resources', n: n(33), avg_ms: 71000, avg_scroll: 64, pct_end: 31 },
        { path: '/ux-portfolios', n: n(18), avg_ms: 124000, avg_scroll: 72, pct_end: 40 }, { path: '/about', n: n(11), avg_ms: 52000, avg_scroll: 80, pct_end: 55 },
        { path: '/barstool', n: n(6), avg_ms: 96000, avg_scroll: 68, pct_end: 35 }, { path: '/claude-skills', n: n(5), avg_ms: 45000, avg_scroll: 60, pct_end: 28 },
        { path: '/proposify', n: n(5), avg_ms: 88000, avg_scroll: 62, pct_end: 30 }, { path: '/links', n: n(4), avg_ms: 15000, avg_scroll: 50, pct_end: 45 },
        { path: '/subscribe', n: n(4), avg_ms: 21000, avg_scroll: 70, pct_end: 60 }, { path: '/veerum', n: n(3), avg_ms: 102000, avg_scroll: 58, pct_end: 25 },
        { path: '/max-retail', n: n(3), avg_ms: 79000, avg_scroll: 55, pct_end: 20 }, { path: '/case-study-to-presentation', n: n(2), avg_ms: 64000, avg_scroll: 66, pct_end: 33 },
        { path: '/privacy', n: n(1), avg_ms: 30000, avg_scroll: 90, pct_end: 80 }, { path: '/community', n: n(1), avg_ms: 25000, avg_scroll: 40, pct_end: 15 }
      ], cur.views),
      clicks: fit([
        { label: 'menu', target: '/resources', n: n(15) }, { label: 'vault-card:50-ux-portfolios-for-inspiration', target: '/ux-portfolios', n: n(11) },
        { label: 'footer', target: '/about', n: n(5) }, { label: 'link', target: 'linkedin.com', n: n(4) }
      ], Math.round(35 * scale)),
      countries: fit([
        { name: 'CA', n: n(24) }, { name: 'US', n: n(21) }, { name: 'IN', n: n(7) }, { name: 'GB', n: n(5) },
        { name: 'DE', n: n(3) }, { name: 'BR', n: n(2) }, { name: 'unknown', n: n(1) }
      ], cur.visitors),
      devices: fit([{ name: 'desktop', n: n(44) }, { name: 'mobile', n: n(23) }, { name: 'tablet', n: n(2) }], cur.visitors),
      skipped: [{ browser: 'Chrome \u00b7 Mac', current: true, since: 'Dec 18' }],
      check: null, lastVisit: new Date(Date.now() - 40 * 60000).toISOString(),
      hiring: [
        { at: 'Dec 18, 2:14 pm', source: 'LinkedIn (featured: free resources)', country: 'CA', city: 'Toronto', caseStudies: ['/barstool', '/proposify'], resume: true },
        { at: 'Dec 16, 10:02 am', source: 'search (google.com)', country: 'US', city: 'Seattle', caseStudies: ['/veerum', '/max-retail'], resume: false }
      ],
      funnel: {
        steps: { reached: reached, saw: saw, started: started, submitted: submitted, gotNew: gotNew, gotExisting: gotExisting },
        ways: {
          saw: { banner: Math.round(saw * 0.7), popup: Math.round(saw * 0.4) },
          started: { banner: Math.round(started * 0.7), popup: Math.round(started * 0.35) },
          submitted: { banner: Math.round(submitted * 0.7), popup: Math.round(submitted * 0.3) }
        },
        stops: fit([{ reason: 'popup-close', n: 5 }, { reason: 'format', n: 2 }, { reason: 'bot-check', n: 1 }], Math.max(0, started - submitted)),
        daily: span === 1 ? [] : buckets.map(function (b) { var r = Math.round(b.vaultVisitors * 0.8); return { key: b.key, reached: r, got: r ? Math.min(r, around(r * 0.22, 1)) : 0, partial: b.partial }; }),
        confirmLink: Math.max(1, gotNew - 1), kitNew: gotNew + 2, kitError: false
      }
    };
  };

  // The newsletter tab's sample: Kit's growth numbers per day (or week or month) and a dozen letters.
  window.bsDemoNewsletter = function (period, from, to) {
    var today = TZ_TODAY, w = windowFor(period, from, to, today), start = w.start, end = w.end;
    var days = Math.round((new Date(end + 'T12:00:00Z') - new Date(start + 'T12:00:00Z')) / 864e5) + 1, label = null;
    if (days === 1) { start = addDays(end, -6); days = 7; label = 'the 7 days to ' + end; }
    var unit = days <= 31 ? 'day' : days <= 92 ? 'week' : 'month', raw = [];
    for (var d = start; d <= end; d = addDays(d, 1)) raw.push({ day: d, new: around(2, 2), gone: d.slice(8) === '16' ? 44 : rand() < 0.4 ? around(3, 2) : 0 }); // a letter goes out on the 16th
    var total = 3765, groups = [];
    raw.forEach(function (r, i) {
      var k = unit === 'day' ? r.day : unit === 'week' ? Math.floor((raw.length - 1 - i) / 7) : r.day.slice(0, 7);
      var g = groups[groups.length - 1];
      if (!g || g.k !== k) { g = { k: k, from: r.day, to: r.day, new: 0, gone: 0 }; groups.push(g); }
      g.to = r.day; g.new += r.new; g.gone += r.gone;
    });
    for (var j = groups.length - 1, t = total; j >= 0; j--) { groups[j].total = t; t -= groups[j].new - groups[j].gone; }
    var inPeriod = raw.filter(function (r) { return r.day >= w.start; });
    return {
      connected: true, period: period, start: w.start, lastDay: end, today: today,
      subscribers: { total: total, newInPeriod: sum(inPeriod, 'new'), unsubscribed: sum(inPeriod, 'gone'), unit: unit, label: label,
        buckets: groups.map(function (g) { return { from: g.from, to: g.to, new: g.new, gone: g.gone, total: g.total, partial: g.to === today || undefined }; }) },
      letters: [
        ['Sample letter about portfolios', 0, 33.8, 4.5, 1.0], ['A sample letter with a much longer subject line, to see how it wraps', 1, 28.3, 3.3, 0.7],
        ['Sample: the design process', 2, 21.3, 3.5, 0.9], ['Sample: case study tips', 3, 26.1, 2.2, 0.5], ['Sample: tools I use', 4, 29.4, 3.9, 0.4], ['Sample: interview decks', 5, 24.8, 2.9, 0.6]
      ].map(function (x, i) { var dt = new Date(); dt.setUTCMonth(dt.getUTCMonth() - x[1]); dt.setUTCDate(16); return { id: 1000 + i, subject: x[0], sentAt: dt.toISOString(), recipients: 3824 - x[1] * 20, openRate: x[2], clickRate: x[3], left: Math.round((3824 - x[1] * 20) * x[4] / 100), unsubRate: x[4] }; }),
      usual: { openRate: 27.3, clickRate: 3.4, unsubRate: 0.7, of: 6 }
    };
  };
  window.bsDemoLetter = function (id) {
    return { links: [{ url: 'https://www.dandydesign.ca/resources', clicks: 151 }, { url: 'https://example.com/a-sample-tool', clicks: 114 }, { url: 'https://www.dandydesign.ca/ux-portfolios', clicks: 64 }],
      visits: id === 1000 ? 42 : 0 };
  };
})();
