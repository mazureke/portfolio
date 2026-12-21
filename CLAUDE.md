# dandydesign.ca

Emilie Mazurek's portfolio and free UX resources. Static HTML, CSS and JS, with no build step. Vercel deploys `main` to the live site.

## Brand
All design rules live in BRAND.md, which is loaded here:

@BRAND.md

## Layout
- **One folder per page,** each with an `index.html` (`about/`, `resources/`, `ux-portfolios/`, `barstool/`…). Home is the root `index.html`.
- **`styles.css`:** tokens and shared components.
- **`case-study.css`:** VEERUM and Max Retail only.
- **`nav.js`:** the menu on every page.
- **`vault.js`:** the Vault lock on every Vault page (Resources, UX portfolios, Claude skills, the skill page): the popup, the Kit check, the `?key=` link, the remembered browser (`em_vault_unlocked`) and the faded preview. On Resources a locked Vault is a preview instead (every card shows its chip and title with the description blurred and opens the popup, and so do the filter, sort and their buttons; one row, the email band, then more cards, with the page ending partway through a row so the last row is always cut off mid-card, and the ask locks in the middle of the screen, sliding to the centre while its pink panel widens, with the whole page, menu included, dimmed and blurred behind it as you scroll down and clearing as you scroll back up (`.vault-focus` on `<body>`, the same `--scrim` + `--scrim-blur` overlay as the popup; the ask sits above it); the footer is hidden so the page ends there); its band hands the email to `Vault.submitEmail`, and a card click calls `Vault.open(path)` so unlocking goes to that card's page. Mark what fades with `data-vault-gate` (`="short"` for a short fade), a control the unlock button replaces with `data-vault-swap`, and pages that open the popup on load with `data-vault-autoopen` on `<body>`.
- **`api/`:** Vercel functions for the Vault. `vault-check.js` asks Kit about an email and signs new people up through the "Newsletter" form (double opt-in); `vault-status.js` answers "have they confirmed yet?"; `_vault.js` holds the shared helpers. They need `KIT_API_KEY` and `TURNSTILE_SECRET_KEY` in Vercel (Production + Preview, Secret). Emilie sets these herself: never ask for or handle the keys.
- **`track.js` + `api/analytics/`:** first-party site analytics (stage 1 of `claude/site-analytics-plan-dec-2026.md` in her Ghostwriter project). `track.js` loads with `defer` on every public page; add it to any new page. It sends page views (active time, scroll), link clicks and the referrer to `api/analytics/collect.js`, which writes to Neon Postgres (`ANALYTICS_DATABASE_URL`, added by Emilie through the Vercel Marketplace; never ask for or print it). Shared code and the schema are in `api/_analytics.js` (append schema changes, never edit old ones). Name a link's click with `data-analytics="…"` when the automatic label isn't clear. **Vault funnel** (backstage's "vault funnel" panel, Dec 20, 2026): vault.js and Resources push steps onto `window.emq` (`Vault.step(label, target)`), track.js sends them as `kind: 'vault'` events, and the collector accepts only the fixed words in `VAULT_STEPS` / `VAULT_DETAILS` in `api/_analytics.js` (never the email or typed text). Steps: locked-view, ask-seen (banner or popup), field-start, submit, result (new or existing), stop (format, bot-check, too-many, error), popup-close. `report.js` counts visits that reached each step after every step before it, plus a per-day count of visits that reached the locked Vault and got in (backstage's "got in ÷ reached" trend line), Kit's new confirmed subscribers (cached an hour) and visits from `go/newsletter-confirmed`. Backstage draws the steps as Amplitude-style conversion bars on one baseline (the hatched top of each bar is who left since the step before), turned sideways below 640px. **New public pages also go in `PAGES` in `api/analytics/check.js`:** the daily self-check (Vercel cron, 6:00 am Alberta Time, `vercel.json` "crons") confirms each page still loads the counter, the script serves, and a test visit (env `check`, never counted) reaches the database; backstage shows the result and the last real visit. A test fails if a tracked page is missing from that list. **Short links** for LinkedIn and anything she shares: `dandydesign.ca/go/<name>` (`api/go.js`, listed in `api/_go-links.json`; every link needs a plain-English `label` saying where it's pasted, which backstage shows instead of the code name) redirect to a page of her site with `utm_source` (default linkedin) and `utm_campaign=<name>`; track.js records the tags, then takes them out of the address bar. Never tag links between pages of her own site. Backstage groups sources into channels (LinkedIn, newsletter and email, resume, search, AI assistants, other sites, direct or unknown) in `channelOf` in `api/_analytics.js`. Kept 1 year. Emilie's own visits are skipped by the `em_skip` cookie (all of dandydesign.ca, set when she signs in to backstage and refreshed each time the dashboard loads; track.js and the collector both honour it), or per browser with `?analytics=off` (`?analytics=on` undoes both). `package.json` holds the one dependency, the Neon driver.
- **Analytics dashboard (backstage.dandydesign.ca, stage 2):** the page is `analytics/index.html`, served at the root of backstage.dandydesign.ca (`vercel.json`); on dandydesign.ca, `/analytics` is a 404, and backstage only serves `/`, `/api/`, `styles.css`, `brand_assets/` and `vendor/`. On staging, open `/analytics`. Private, `noindex`, its own header (no site menu or footer), never tracked. Signed out, it shows only "sign in." and the Google button: never name the account or what's behind it. "Sign in with Google" (Google Identity Services, public Client ID in `api/_owner.js`, no client secret) → `api/analytics/login.js` checks Google's signature and that the account is exactly howdy@dandydesign.ca, then sets a 30-day `em_owner` cookie (Secure, HttpOnly, SameSite=Strict; only its SHA-256 hash is stored). Five tabs, one per job (Emilie, Dec 21, 2026): overview (visits · new subscribers · people coming back · resource clicks, the chart, likely hiring), traffic, content, vault, newsletter; only the tab on screen is drawn, and `#traffic` etc. link to a tab. Cards have tabs of their own but no subtitles or ⓘ (ⓘ only on number rows; the longer notes live in "about these numbers"). `api/analytics/report.js` returns owner-only aggregates in Alberta Time; `api/analytics/newsletter.js` reads Kit (growth stats per day, week or month, the latest 12 letters' stats, and one letter's top links on demand, with its link queries dropped), cached in `analytics_meta` (a day for past windows, 10 minutes for today); staging shows preview data, the live site shows production. The Google client's allowed origins are dandydesign.ca, www.dandydesign.ca, backstage.dandydesign.ca and the staging link: add any new host there (Google Cloud project "dandydesign analytics", owned by howdy@dandydesign.ca).
- **`vendor/`:** third-party scripts kept in the repo, never loaded from another site: Cally 0.10.1 (MIT, licence beside it), the calendar in backstage's period menu. backstage.dandydesign.ca serves `/vendor/` too (`vercel.json`).
- **Privacy page (`/privacy`):** must match what the site collects. Update it (and its date) in the same commit as any tracking or data change.
- **Page-only CSS** goes in a `<style>` tag in that page.
- **`vercel.json`:** routes `subscribe.dandydesign.ca` to `/subscribe` and `backstage.dandydesign.ca` to the dashboard, and holds the redirects.
- **`scripts/`:** Python helpers for the UX portfolios page.
- **`.vercelignore`:** keeps files that aren't for visitors (CLAUDE.md, BRAND.md, `.claude/`, `scripts/`, `case studies/`) off the live site. Add any new working file there.
- **`ux-help/` is retired** (Dec 2026: Emilie no longer offers coaching). It isn't published (`.vercelignore`), and `/ux-help` and `/mentorship` redirect to `/subscribe` (`vercel.json`). Don't link to it.
- **`case studies/` is an old copy.** The live case studies are `/barstool`, `/proposify`, `/veerum` and `/max-retail`. Don't edit the copy.
- **Home desk rules** are in `.claude/rules/hero-desk.md`. They load when you work on `index.html`.

## Run and check
- **Serve from the repo root:** `python3 -m http.server 8000`, then open http://localhost:8000.
  - Never open pages with `file://`, because absolute paths like `/styles.css` break.
- **Vault pages:** Resources (Vault area), UX portfolios, Claude skills and the skill page are locked. Add `?key=vault-7h2k9p` to open them. Locally the `/api` functions don't run, so test the popup with the API mocked; the real Kit check only works on Vercel.
- **Before showing a change:**
  - Look at every touched page at 1280px and 390px wide, before and after.
  - Run axe.
  - Check computed styles on the rendered pages, not only the code.
  - Run the UI check in `.claude/rules/ui-check.md` (it loads when you edit pages).
- **Known axe false positives:**
  - About hero: white text over the photo, measured at 5.1:1 or better.
  - The tiny print on the home desk's boarding pass.

## Shipping
- **One preview link, always:** Emilie keeps one link open in her browser preview panel, so every preview goes on the `staging` branch: https://portfolio-git-staging-dandydesign.vercel.app (add `?key=vault-7h2k9p` for Vault pages). Never send her a new preview link.
- **Branch:** work on a local `preview/<topic>` branch made from the latest `origin/main`. To show it, push it to staging: `git push --force-with-lease origin HEAD:staging`.
  - Before replacing staging, check it holds nothing unmerged from another session (`git fetch origin +refs/heads/staging:refs/remotes/origin/staging`, then `git log origin/main..origin/staging`). If it does and it isn't yours, ask Emilie first.
  - One topic on staging at a time.
- **Preview first:** show it to Emilie on the staging link. Merge to `main` only after her yes. `main` goes live.
- **Other sessions push to `main` too.** Pull or rebase before merging, and keep their changes when you resolve a conflict.
- **Every push is a deploy.** Use one topic per branch, and group related fixes into one commit. Vercel is on Pro until Emilie cancels by January 15, 2027. After that it's back on the free plan: 100 deploys a day, previews included, so batch pushes.
- **Live means the Production deploy finished.** After merging to `main`, the commit's preview status can already say success. Wait for the deploy whose environment is `Production` to succeed (`gh api "repos/mazureke/portfolio/deployments?sha=<sha>"`), then check dandydesign.ca itself before telling Emilie it's live.
- **Commit as Emilie, so the work shows on her GitHub contribution graph.** `.claude/settings.json` does this at the start of every session (a SessionStart hook sets the name, email and `core.hooksPath .githooks`), and `.githooks/pre-commit` refuses any commit not signed as her (Dec 21, 2026, after a session's commits went out as Claude). If the hook didn't run, run `git config user.name "Emilie Mazurek"` and `git config user.email "howdy@dandydesign.ca"` in this repo, and check with `git log -1 --format='%an <%ae>'` after committing. GitHub only credits commits whose author email is linked to her account (mazureke); commits signed as Claude (noreply@anthropic.com) don't count for her.
- **Commit messages** say what changed and why: `fix nav toggle aria state on mobile`, not `update index.html`.
- **Staging:** run `git status` first. Stage files by name, never `git add .` or `-A`.
- **When a brand decision changes,** update `styles.css` and BRAND.md in the same commit.

## Code rules
- **Custom CSS only:** no Tailwind, no Google Fonts.
- **Animation:** only animate `transform` and `opacity`. Never `transition: all`.
- **States:** every interactive element has hover, focus-visible and active states.
- **WCAG 2.0 AA minimum:** contrast, semantic HTML, a skip link, visible focus, one `<h1>` per page.
- **Build only what's asked:** no extra sections, no "coming soon" pages.
