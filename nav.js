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

// Clear menu at the top; page-coloured once content scrolls under it.
// On pages with a full-bleed photo (About), it stays clear until you're past the photo.
(function () {
  const nav = document.querySelector('.nav');
  if (!nav) return;
  const photo = document.querySelector('.about-hero');
  const navH = nav.offsetHeight || 64;
  function update() {
    const limit = photo ? photo.getBoundingClientRect().bottom + window.scrollY - navH : 8;
    nav.classList.toggle('nav--solid', window.scrollY > limit);
  }
  update();
  window.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', update);
})();
