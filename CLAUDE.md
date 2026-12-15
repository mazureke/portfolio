# CLAUDE.md — Emilie Mazurek Portfolio

## Project Overview
Personal portfolio site for Emilie Mazurek — Senior Product Designer. Multi-page static site.

**Pages:** `index.html` · `about.html` · `community.html` · `links.html` · `veerum.html` · `barstool.html` · `proposify.html` · `max-retail.html`
**Shared:** `styles.css` · `nav.js`

## Local Server
- **No Node.js on this machine.** Use Python instead.
- Start server: `cd "/Users/emiliemazurek/Documents/Cursor/Website design" && /usr/bin/python3 -m http.server 3000 &>/tmp/portfolio-server.log &`
- Site available at: `http://localhost:3000`
- Check if already running before starting a new instance: `lsof -i :3000`

## Screenshots
- No Puppeteer/Node available. Ask the user to share a browser screenshot, or use whatever screenshot tool is available.
- Always serve from localhost, never from `file:///`.

## Brand Assets
All assets live in `brand_assets/`:
- `Emilie rainbow@3x.png` — rainbow wordmark (use in nav)
- `Emilie Black@3x.png` — black wordmark (use in footer, inverted to white)
- `Rainbow Favicon Bold@3x.png` — favicon
- `images/DSC03735.jpg` — hero headshot (full-body swing photo)
- `images/DSC03711.jpg` — alternate headshot (closer crop, golden hour)

## Design System
**Colors (exact hex — never use Tailwind defaults):**
- `--coral: #E8584A` — warnings and danger only; last choice of the five for anything else
- `--pink: #F07DB5`
- `--periwinkle: #6B77C8`
- `--purple: #6347E8`
- `--mint: #7DD4B0`
- `--dark: #1A1A1A` — text step 1 (titles, main text, dark buttons)
- `--text-2: #474747` — text step 2 (secondary text)
- `--text-3: #6B6B6B` — text step 3 (lightest text; don't go lighter, it fails WCAG AA on --bg)
- Style reference: Timeleft iOS on Mobbin — neutral grey text steps, warmth in the manila background and beige surfaces, white cards
- `--white: #FFFFFF`
- `--off-white: #F5F1EA`
- `--bg: #F8F6F1` — page background (matches Figma posts)
- `--line: #D9D9D9` — borders on cards, pills and inputs (matches Figma posts)
- `--accent: var(--pink)` — main accent; fills behind dark text only (never text, never white text on it)
- `--accent-strong: #C01669` — deep pink bonus for links and key words (not outlines)
- `--focus: var(--dark)` — focus rings and selected outlines are near-black, 2px
- Pill and tag tints: `--pink-tint #FDECF4`, `--mint-tint #ECF9F3`, `--periwinkle-tint #E9EBF7`, `--coral-tint #FCE6E4`, `--purple-tint #E8E3FC` (15% of each brand colour). Recipe: tint fill + `1px solid` outline in the full brand colour + `--dark` text. Soft colour for differentiation only; never bold fills.
- Vault labels: Made by me → pink tint · Tried & true → mint tint · Testing → periwinkle tint · Caught my eye → purple tint · Needs email → neutral (`--off-white` fill, `--line` outline)
- Cards: always white (`--white`) with a `--line` border. Hover = border `--text-3` + `translateY(-3px)`, no drop shadows. Shadows only on floating layers (menus, modals).
- Text: never fade text with `opacity`; use `--text-2` or `--text-3`.
- Page widths: reading pages use `.container` (1120px). Gallery pages (Resources, UX portfolios) add `page-wide` to `<body>` for 1360px, with nav and footer widened to match.
- Corners: 3 tokens only. `--radius-sm` 8px (inputs, icon tiles, code, sidebar rows) · `--radius-card` 16px (cards, images, panels) · `--radius-pill` (tags, pills, buttons). Circles use 50%. Never add another radius.
- Spacing: 6 steps only. `--space-xs` 8px · `--space-s` 16px · `--space-m` 24px · `--space-l` 32px · `--space-xl` 48px · `--space-section` clamp(64–96px) between page sections. Never add a step or a one-off px value. Pill, button, input and tag padding stay inside each component. Top of a page clears the menu with `calc(var(--nav-h) + …)` (`--nav-h` 64px).
- `--ink-pen: #284283` — navy pen ink for handwritten titles and hand-drawn arrows

**Typography:**
- Font: ITC Avant Garde Gothic, self-hosted from `brand_assets/Typography/`. Book and Demi load from rebuilt `.woff2` files (the original CE `.otf` files fail in Chrome). Everything is Avant Garde except the handwritten titles (system handwriting stack) and code (monospace).
- Type scale: 8 styles, tokens in `styles.css`. Never add a new size; use a token.
  - `--fs-h1` clamp(44–72px) Bold 800 · one h1 per page
  - `--fs-h2` clamp(24–28px) Bold 800
  - `--fs-h3` 20px Bold 800
  - `--fs-h4` 17px Bold 800
  - `--fs-lead` 20px Book 400, `--text-2` · intro paragraph under a title (a `<p>`, not a heading)
  - `--fs-body` 17px Book 400, line-height 1.75
  - `--fs-small` 14px Book 400 (meta, descriptions) · Demi 700 for buttons and links
  - `--fs-label` 12px Book 400, caps, letter-spaced
- Lowercase brand voice, written into the HTML text (not CSS), so names keep their capitals:
  - Lowercase: headings h1–h4, menu and footer links, resources sidebar, filter pills.
  - Keep capitals: brand, product, company and people names as they officially appear (Claude, Figma, Lyssna, Barstool Sports Store, VEERUM, Nielsen Norman Group…), acronyms (UX, AI, PDF, ATS, ROI, KPIs) and the pronoun "I".
  - Titles of other people's work (courses, articles) keep their original capitalization.
  - Her own name and the Vault are lowercase: "emilie mazurek", "the vault".
  - Caps labels stay caps.
- Card titles are real headings (h3), not paragraphs.
- No Google Fonts — do not re-add the @import

**Work card colors** (decided Dec 2026: all cards are white; home page case study pills are neutral — the same label always looks the same; case study colour only shows on the "Next case study" tag; a full case study rework is planned):
- Max Retail → `card-purple`
- VEERUM → `card-periwinkle`
- Barstool Sports Store → `card-pink` (not coral)
- Proposify → `card-mint`

## Output Rules
- Multi-page site — each page is its own `.html` file
- Shared styles go in `styles.css`; page-specific styles in a `<style>` tag per file
- No Tailwind CDN (not used in this project — custom CSS only)
- No `transition-all` — only animate `transform` and `opacity`
- Every interactive element needs hover, focus-visible, and active states
- WCAG 2.0 AA minimum (contrast, semantic HTML, skip nav, focus indicators)

## Nav Structure
- The menu shows on every page. Home only: hidden over the desk (`nav--auto-hide`), slides in once you scroll past it.
- Background fades with scroll (`--nav-p`, set by `nav.js`): clear at the top, solid `--bg` once content scrolls under it. No bottom line.
- Over a full-width hero photo (About): soft dark scrim at the top of the photo, white logo and links, fading to manila with the normal colours across the last 140px of the photo. White text over the scrim measured at 5.1:1 or better; axe can't see photos, so it flags this falsely.
`[rainbow logo] → work · about · community · resources` — all lowercase (brand), in the HTML text itself, menu and footer alike; no CTA button
`/links` page is footer-only (not in primary nav)
- Footer on every page: work · about · community · resources · links (same order everywhere)

## Git & Version Control
- This repo is tracked in git and pushed to GitHub — **commit and push after every single change**, no exceptions.
- Do not batch changes across multiple user messages. Each task or fix = one commit + push before moving on.
- Commit messages must be clean and descriptive — describe what changed and why, not just "update files".
  - Good: `add community page with resource grid and mentoring services`
  - Good: `fix nav toggle aria state on mobile`
  - Bad: `update index.html`, `changes`, `wip`
- Stage specific files by name — never `git add .` or `git add -A` (risks committing unintended files).
- Always `git push` after committing so GitHub stays in sync.
- Check `git status` before committing to confirm only intended files are staged.

## Hero Desk (index.html)

Bird's-eye draggable desk scene. All desk items live in `#deskSurface` with class `desk-item`.
Desk element PNGs live in `desk_elements/`: `monstera.png`, `iced-matcha.png`, `hubba_bubba_airpods.png`.

**Physics system (inline `<script>` at bottom of index.html):**
- `pushItems` — cursor pushes items away; items stay where they land (no spring-back). Sketchbook, pens, and stickies are excluded from this loop.
- `penTick` — pens roll along their long axis only.
- `stickyTick` — stickies wiggle (rotate) when cursor is near; they don't translate.
- Matcha collision — items in `pushItems` are stopped at the matcha boundary and can't pass through it; contact triggers a matcha wiggle.
- Matcha wiggle + splash — `mOmega`/`mTheta` spring system; splash blobs spawn on hover and stain the coral sticky if they land on it.
- Notebook page flip — 3 stacked `.di-page-flip` elements inside `.di-sketchbook`. Each `mouseenter` flips the next unflipped page (adds `.flipping`, `animation-fill-mode: forwards` so it stays). The flipping page gets `z-index: 99` during animation, drops to `0` on `animationend`. `flippedCount` tracks progress; stops after all 3 are flipped.

**Key structural rules:**
- `.di-monstera` — PNG image (`desk_elements/monstera.png`), top-right corner, static.
- `.di-matcha-group` — excluded from `allItems` settle animation and push physics; has its own wiggle loop.
- `.di-sketchbook` — excluded from push physics; uses page-flip interaction instead. Has `perspective: 700px` for 3D flip.
- Sticky notes are `<a>` tags linking to case studies. Inner wrapper `.di-sticky-inner` handles the peel-up hover transform and `overflow: hidden` (do not flatten this structure — the matcha stain appends into `.di-sticky-inner`).
- `data-rot` attribute on each draggable stores the base rotation in degrees for physics calculations.

## Memory Files (auto-update required)
Three live reference files in `.claude/projects/.../memory/`. After any task that touches the items below, update the relevant file before committing:
- **`services.md`** — update when: a service is added, removed, repriced, or its booking URL changes
- **`intake_forms.md`** — update when: any form question is added, removed, reworded, or reordered for any session type
- **`booking_architecture.md`** — update when: an integration status changes (e.g. Stripe goes live, Zapier is set up), a new tool is added, or a pending item is completed

## Hard Rules
- Never invent brand colors — use the hex values above
- Never use default Tailwind palette
- No "coming soon" pages — build everything fully
- Do not add sections or features not asked for
- Do not use `transition-all`
