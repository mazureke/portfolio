#!/bin/bash
# Saves a sharp, full-length picture of each portfolio homepage on dandydesign.ca/ux-portfolios.
# What it does: opens a separate, empty Chrome window (none of your sign-ins), visits the 71 addresses below one at a time,
# scrolls each one and saves pictures in a folder called portfolio-captures in your home folder. Nothing is sent anywhere.
# To stop: press Control + C. Run it again and it carries on where it stopped.
set -e
OUT="$HOME/portfolio-captures"; TOOLS="$OUT/.tools"; mkdir -p "$TOOLS"; cd "$TOOLS"
have_node() { command -v node >/dev/null 2>&1 && command -v npm >/dev/null 2>&1 && [ "$(node -p 'process.versions.node.split(".")[0]')" -ge 20 ]; }
[ -d "$TOOLS/node/bin" ] && export PATH="$TOOLS/node/bin:$PATH"
if ! have_node; then
  echo "Getting Node (the tool that runs this), just for this folder..."
  ARCH=$([ "$(uname -m)" = arm64 ] && echo arm64 || echo x64); BASE="https://nodejs.org/dist/latest-v22.x"
  curl -fsSL "$BASE/SHASUMS256.txt" -o sums.txt
  FILE=$(grep "darwin-$ARCH.tar.gz" sums.txt | awk '{print $2}'); curl -fL --progress-bar "$BASE/$FILE" -o "$FILE"
  grep " $FILE\$" sums.txt | shasum -a 256 -c - >/dev/null || { echo "The Node download looks damaged. Please run this again."; exit 1; }
  rm -rf node; mkdir node; tar -xzf "$FILE" -C node --strip-components 1; rm "$FILE"; export PATH="$TOOLS/node/bin:$PATH"
fi
[ -f package.json ] || echo '{"private":true}' > package.json
[ -d node_modules/playwright-core ] || { echo "Getting the browser helper..."; npm install --silent --no-audit --no-fund playwright-core@1.66.1; }
if [ -d "/Applications/Google Chrome.app" ] || [ -d "$HOME/Applications/Google Chrome.app" ]; then export CAP_CHANNEL=chrome
else echo "Getting a browser..."; PLAYWRIGHT_BROWSERS_PATH="$TOOLS/browsers" node node_modules/playwright-core/cli.js install chromium; export PLAYWRIGHT_BROWSERS_PATH="$TOOLS/browsers"; fi
cat > sites.json <<'CAPSITES'
[
["emmi-wu", "https://www.emmiwu.com/"],
["joe-parker-rees", "https://www.joeparkerrees.com/"],
["madhurima-chatterjee", "https://www.madhurima.me/"],
["royden-so", "https://roydenso.com/"],
["leo-fu", "https://www.leofu.ca/"],
["prasetyo-aji-muhammad", "https://prasetyoam.vercel.app/"],
["lakshya-chopkar", "https://lakshyachopkar.com/"],
["krishnaveni-doddi", "https://krishnaveni-doddi.vercel.app/"],
["rohit-r-nath", "https://rohitrnath.com/"],
["raja-zubair", "https://www.rajazubair.me/"],
["oksana-illyashenko", "https://oksanaillyashenko.com/"],
["giusy-azzolina", "https://giusy-azzolina-designer.framer.website/work"],
["miranda-yang", "https://www.miranda-yang.space/"],
["matt-phillips", "https://mattphillipsdesign.com/"],
["amelia-zhang", "https://ameliazhang.vercel.app/"],
["vitalik-korolev", "https://www.korolev.uk/"],
["shapeshyft", "https://www.shapeshyft.co.uk/"],
["pacome-pertant", "https://pacomepertant.com/"],
["hamza-alabou", "https://www.hamzaalabou.com/"],
["harin-nitisvaar", "https://harin.design/"],
["megan-yap", "https://meganyap.me/"],
["caleb-wu", "https://www.calebwu.ca/"],
["airla-fan", "https://airladesigns.com/"],
["tanya-singh", "https://tanyadesign.space/"],
["remy-godet", "https://remygodet.fr/"],
["allisha-choi", "https://www.allishachoi.com/"],
["sharlee", "https://www.itssharl.ee/"],
["holyoke-hirsch", "https://www.holyokehirsch.com/"],
["greg-wolff", "https://www.greg-wolff.com/"],
["gloria-lo", "https://www.glorialo.design/"],
["ayush-wanjari", "https://www.ayushwanjari.com/"],
["nighot", "https://nighot.com/"],
["rajiv-sancheti", "https://www.rajivsancheti.com/"],
["verlichen", "https://verlichen.com/"],
["michelle-gore", "https://michellegore.com/"],
["jeremy-stokes", "https://www.jeremy-stokes.com/"],
["adam-riddle", "https://www.adamriddle.com/"],
["elliot-owen", "https://www.byelliotowen.com/"],
["kurt-winter", "https://www.kurtwinterdesign.com/"],
["rachel-he", "https://www.rachelyhe.com/"],
["yichen-xie", "https://www.yichenxie.com/"],
["joanne-cho", "https://www.joannecho.me/"],
["yuki-asakura", "https://www.yukiasakura.com/"],
["lee-dave", "https://www.leedave.com/"],
["jonny-czar", "https://www.jonnyczar.com/"],
["anna-deu", "https://www.annadeu.com/"],
["gina-chee", "https://ginachee.com/"],
["audrey-chou", "https://www.audreychou.com/"],
["max-berger", "https://uxfol.io/maxberger"],
["alex-lakas", "https://www.alexlakas.com/"],
["chengsu-chen", "https://www.chengsuchen.com/"],
["heck-house", "https://heckhouse.com/"],
["elizabeth-wang", "https://www.elizabethwang.design/"],
["adrian-harwood", "https://adrianharwood.com/"],
["tom-parkes", "https://www.tparkes.com/"],
["lola-jiang", "https://lolajiang.com/index.html"],
["pratibha-joshi", "https://www.pratibhajoshi.com/"],
["aretoo", "https://www.aretoo.design/"],
["josh-lucas", "https://joshglucas.com/"],
["ed-chao", "https://www.thatedchao.com/"],
["kyson-dana", "https://www.kysondana.com/"],
["paniati", "https://paniati.com/home"],
["michael-latwersky", "https://michaellatwersky.com/"],
["josie", "https://www.itsjosie.com/"],
["faith-kaufman", "https://www.faithkaufman.com/"],
["buzz-usborne", "https://buzzusborne.com/"],
["ivo-mynttinen", "https://ivomynttinen.com/"],
["abdus-salam", "https://abdussalam.pk/"],
["zaid-syed", "https://www.zaidsyed.com/"],
["robin-noguier", "https://robin-noguier.com/"],
["strelioff", "https://www.strelioff.com/"]
]
CAPSITES
cat > capture.mjs <<'CAPJS'
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright-core';
const OUT = process.env.CAP_OUT, SITES = JSON.parse(fs.readFileSync(process.env.CAP_SITES, 'utf8'));
const W = 1280, H = 800, SCALE = 2.25, STEP = 700, MAX = 20, SITE_LIMIT = 180000;
const QUICK = !!process.env.CAP_QUICK, wait = ms => new Promise(r => setTimeout(r, QUICK ? ms / 5 : ms));
const args = ['--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--hide-scrollbars', '--mute-audio'];
let browser, ctx, page;
async function start() {
  if (browser) await browser.close().catch(() => {});
  browser = await chromium.launch({ channel: process.env.CAP_CHANNEL || undefined, headless: !!process.env.CAP_HEADLESS, args });
  ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: SCALE, acceptDownloads: false, locale: 'en-US' });
  page = await ctx.newPage(); page.setDefaultTimeout(30000);
  page.on('dialog', d => d.dismiss().catch(() => {}));
  ctx.on('page', p => { if (p !== page) p.close().catch(() => {}); });
}
// Runs in the site: finds what scrolls (the page, or a big box inside it)
const HELP = () => {
  const root = document.scrollingElement;
  const pick = () => {
    if (root.scrollHeight > innerHeight + 40 && getComputedStyle(document.body).overflowY !== 'hidden') return root;
    let best = null;
    for (const e of document.querySelectorAll('body *')) {
      if (e.scrollHeight <= e.clientHeight + 40 || e.clientWidth < innerWidth * 0.6 || e.clientHeight < innerHeight * 0.6) continue;
      if (/auto|scroll/.test(getComputedStyle(e).overflowY) && (!best || e.scrollHeight > best.scrollHeight)) best = e;
    }
    return best || (root.scrollHeight > innerHeight * 1.3 ? root : null);
  };
  const el = pick();
  window.__cap = {
    info: () => el ? { kind: el === root ? 'page' : 'box', height: el.scrollHeight, view: el === root ? innerHeight : el.clientHeight, top: el === root ? 0 : Math.round(el.getBoundingClientRect().top) } : null,
    to: y => { el.scrollTo({ top: y, behavior: 'instant' }); return el.scrollTop; },
    at: () => el.scrollTop,
    // Menus that follow you down the page would repeat in every screen: hide the small ones, and let sticky ones stay in their place
    calm: () => { for (const e of document.querySelectorAll('body *')) {
      const s = getComputedStyle(e), r = e.getBoundingClientRect();
      if (s.position === 'fixed' && r.height > 0 && (r.height < 170 || r.width < innerWidth * 0.35)) e.style.setProperty('visibility', 'hidden', 'important');
      else if (s.position === 'sticky' && r.height < 520 && (r.height < 170 || r.width < innerWidth * 0.5)) e.style.setProperty('position', 'relative', 'important'), e.style.setProperty('top', 'auto', 'important'), e.style.setProperty('bottom', 'auto', 'important');
    } },
    banners: () => { for (const e of document.querySelectorAll('[id*="cookie" i],[class*="cookie" i],[id*="consent" i],[class*="consent" i],[aria-label*="cookie" i]')) {
      const s = getComputedStyle(e); if ((s.position === 'fixed' || s.position === 'absolute') && e !== document.body) e.style.setProperty('display', 'none', 'important'); } },
    ready: () => [...document.images].filter(i => { const r = i.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight && r.width > 0; }).every(i => i.complete),
  };
  return window.__cap.info();
};
async function settle(ms) { await wait(ms); for (let i = 0; i < 12; i++) { if (await page.evaluate(() => window.__cap ? __cap.ready() : true).catch(() => true)) break; await wait(300); } }
async function shot(dir, name) { await page.screenshot({ path: path.join(dir, name + '.jpg'), type: 'jpeg', quality: 93, timeout: 45000 }); }
async function capture(slug, url, dir) {
  const m = { slug, url, saved: new Date().toLocaleDateString('en-CA'), scale: SCALE, width: W, view: H, screens: [] };
  let status = null;
  try { const r = await page.goto(url, { waitUntil: 'load', timeout: 45000 }); status = r && r.status(); }
  catch (e) { if (!/Timeout/i.test(e.message)) throw e; m.slow = true; }
  m.status = status; m.finalUrl = page.url(); m.title = await page.title().catch(() => '');
  await wait(8000);
  let info = await page.evaluate(HELP); await page.evaluate(() => __cap.banners()); await settle(500);
  await shot(dir, 'top');
  if (!info) { // no normal scrolling: try the mouse wheel, as some 3D and full-screen sites do
    m.kind = 'wheel'; await page.mouse.move(W / 2, H / 2);
    for (let i = 1; i <= 7; i++) { await page.mouse.wheel(0, 700); await wait(1800); await shot(dir, 'wheel' + i); m.screens.push({ file: 'wheel' + i }); }
    return m;
  }
  Object.assign(m, { kind: info.kind, boxTop: info.top, boxView: info.view });
  for (let y = 0, n = 0; n < MAX * 2; n++, y += 450) { // walk down once so everything loads and fades in
    await page.evaluate(v => __cap.to(v), y); await wait(350);
    info = await page.evaluate(() => __cap.info()); if (y + info.view >= info.height) break;
  }
  await wait(800); await page.evaluate(() => __cap.to(0)); await settle(1500);
  const step = Math.min(STEP, info.view - 100); let last = -1;
  for (let i = 0; i < MAX; i++) {
    if (i === 1) await page.evaluate(() => __cap.calm());
    await page.evaluate(v => __cap.to(v), i * step); await settle(i ? 900 : 300);
    const y = await page.evaluate(() => __cap.at()); if (i && y <= last + 1) break;
    const name = 's' + String(i).padStart(2, '0'); await shot(dir, name);
    const after = await page.evaluate(() => __cap.at()); m.screens.push({ file: name, y, after }); last = y;
    info = await page.evaluate(() => __cap.info()); if (y + info.view >= info.height - 1) break;
    if (i === MAX - 1) m.cut = true;
  }
  m.height = info.height; return m;
}
fs.mkdirSync(OUT, { recursive: true }); await start();
const ok = [], bad = []; let n = 0;
for (const [slug, url] of SITES) {
  n++; const dir = path.join(OUT, slug), meta = path.join(dir, 'info.json');
  if (fs.existsSync(meta)) { console.log(`${n} of ${SITES.length}  ${slug}  already done`); ok.push(slug); continue; }
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  let timer;
  try {
    const m = await Promise.race([capture(slug, url, dir), new Promise((_, no) => { timer = setTimeout(() => no(new Error('took too long')), SITE_LIMIT); })]);
    clearTimeout(timer); fs.writeFileSync(meta, JSON.stringify(m, null, 1)); ok.push(slug);
    console.log(`${n} of ${SITES.length}  ${slug}  saved (${m.screens.length} screens)`);
  } catch (e) {
    clearTimeout(timer); const why = String(e.message).split('\n')[0].slice(0, 160); bad.push([slug, why]); fs.writeFileSync(path.join(dir, 'problem.txt'), why);
    console.log(`${n} of ${SITES.length}  ${slug}  couldn't save, moving on`); await start();
  }
}
await browser.close();
const dirs = fs.readdirSync(OUT).filter(d => fs.statSync(path.join(OUT, d)).isDirectory()).sort();
for (const f of fs.readdirSync(OUT)) if (/^part-\d+\.tar$/.test(f)) fs.rmSync(path.join(OUT, f));
for (let i = 0; i * 10 < dirs.length; i++) execFileSync('tar', ['-cf', path.join(OUT, `part-${i + 1}.tar`), '-C', OUT, ...dirs.slice(i * 10, i * 10 + 10)]);
fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify({ ok, bad }, null, 1));
console.log(`\nAll done. ${ok.length} saved, ${bad.length} couldn't be saved.${bad.length ? '\nMissed: ' + bad.map(b => b[0]).join(', ') : ''}\nGo back to Claude and say it's finished.`);
CAPJS
export CAP_OUT="$OUT" CAP_SITES="$TOOLS/sites.json"
echo; echo "Starting. A Chrome window will open and work through the portfolios. You can keep using your Mac, but leave that window open."; echo
if command -v caffeinate >/dev/null; then caffeinate -i node capture.mjs; else node capture.mjs; fi
