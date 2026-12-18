// Mobile nav toggle
const toggle = document.getElementById('navToggle');
const links  = document.getElementById('navLinks');

if (toggle && links) {
  toggle.addEventListener('click', () => {
    const open = links.classList.toggle('open');
    toggle.setAttribute('aria-expanded', open);
  });
  // Close on link click
  links.querySelectorAll('a').forEach(a => {
    a.addEventListener('click', () => {
      links.classList.remove('open');
      toggle.setAttribute('aria-expanded', 'false');
    });
  });
}

// Mark current page in nav
const path = window.location.pathname.replace(/\/$/, '') || '/';
document.querySelectorAll('.nav-links a').forEach(a => {
  const href = (a.getAttribute('href') || '').replace(/\/$/, '') || '/';
  if (href === path) {
    a.setAttribute('aria-current', 'page');
  }
});

// Menu background: clear at the top, fading to solid manila (no line) as content scrolls under it.
// Over a full-width hero photo (About), the menu is white over a soft scrim and fades
// to manila with dark text across the last stretch of the photo.
(function () {
  const nav = document.querySelector('.nav');
  if (!nav) return;
  const photo = document.querySelector('.about-hero');
  const FADE = 140;
  let light = null;
  if (photo) {
    nav.classList.add('nav--on-photo');
    const logo = nav.querySelector('.nav-logo img');
    if (logo) {
      light = document.createElement('img');
      light.src = '/brand_assets/Emilie Black@3x.png';
      light.alt = '';
      light.setAttribute('aria-hidden', 'true');
      light.className = 'nav-logo-light';
      light.height = logo.height; light.width = logo.width;
      logo.after(light);
      nav._logo = logo;
    }
  }
  function update() {
    const navH = nav.offsetHeight || 64;
    let p;
    if (photo) {
      const bottom = photo.getBoundingClientRect().bottom;
      p = (navH + FADE - bottom) / FADE;
    } else {
      p = window.scrollY / 40;
    }
    p = Math.max(0, Math.min(1, p));
    nav.style.setProperty('--nav-p', p.toFixed(3));
    if (light) { light.style.opacity = 1 - p; nav._logo.style.opacity = p; }
  }
  update();
  window.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', update);
})();

// Intro paragraphs: never leave fewer than 3 words on the last line.
// Glues the last 3 words with non-breaking spaces so they always wrap together (BRAND.md, Page headers).
(function () {
  const MIN_WORDS = 3;
  document.querySelectorAll('.page-lead, .pf-lead, .m-hero-lead, .cs-lead, .claim, .sub-lead').forEach(el => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    let toJoin = MIN_WORDS - 1;
    let seenWord = false;
    for (let i = nodes.length - 1; i >= 0 && toJoin > 0; i--) {
      const chars = nodes[i].nodeValue.split('');
      for (let j = chars.length - 1; j >= 0 && toJoin > 0; j--) {
        if (/\s/.test(chars[j])) {
          if (seenWord) { chars[j] = ' '; toJoin--; seenWord = false; }
        } else {
          seenWord = true;
        }
      }
      nodes[i].nodeValue = chars.join('');
    }
  });
})();

// Footer year: keep "© YYYY" current so it never goes stale (the HTML year is the fallback without JavaScript)
(function () {
  var year = String(new Date().getFullYear());
  document.querySelectorAll('.footer-copy').forEach(function (el) {
    var t = el.firstChild; // only the text before the privacy link, so the link survives
    if (t && t.nodeType === 3) t.nodeValue = t.nodeValue.replace(/© \d{4}/, '© ' + year);
  });
})();
