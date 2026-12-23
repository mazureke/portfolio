# dandydesign.ca brand

The brand rules for Emilie Mazurek's portfolio site. The tokens live in `styles.css` (`:root`), and this file explains how to use them.

**The code is the source of truth.** Change a token in `styles.css` first, then update this file in the same commit.

**Style reference:** Timeleft iOS on Mobbin. Manila background, white cards, grey borders, neutral grey text, and colour only as small accents.

## Colour

### Neutrals
| Token | Hex | Use |
|---|---|---|
| `--bg` | #F8F6F1 | Page background (matches her Figma posts) |
| `--white` | #FFFFFF | Cards |
| `--off-white` | #F5F1EA | Warm surfaces, "Needs email" tag |
| `--beige` | #EDE6DA | Selected row in a side menu (with bold dark text) |
| `--line` | #D9D9D9 | Borders on cards, pills and inputs |
| `--dark` | #1A1A1A | Text step 1: titles, main text, dark buttons, active pills |
| `--text-2` | #474747 | Text step 2: secondary text, lead paragraphs |
| `--text-3` | #6B6B6B | Text step 3: the lightest text allowed (4.9:1 on `--bg`) |

- Never fade text with `opacity`. Use `--text-2` or `--text-3`.
- Never go lighter than `--text-3`: it would fail WCAG AA.

### Brand colours
Order of preference: pink, mint, periwinkle, purple, coral.

| Token | Hex | Tint (15%) |
|---|---|---|
| `--pink` | #F07DB5 | `--pink-tint` #FDECF4 |
| `--mint` | #7DD4B0 | `--mint-tint` #ECF9F3 |
| `--periwinkle` | #6B77C8 | `--periwinkle-tint` #E9EBF7 |
| `--purple` | #6347E8 | `--purple-tint` #E8E3FC |
| `--coral` | #E8584A | `--coral-tint` #FCE6E4 |

- **Pink is the one main accent** (`--accent`). Use it only as a fill behind dark text: no pink text, and no white text on pink.
- **Deep pink `--accent-strong` #C01669** is for links and key words only, not outlines or fills.
- **Coral means warnings and danger.** It's the last choice for anything else.
- **Errors: `--error` #B42318** (Emilie, Dec 23, 2026). Error text is this red, bold, with a red "!" circle before it, and the field gets a 2px outline in the same red. It reads on white, the page and the pink cards (5.8:1 or better). Never coral for error text: it only reaches 3.1:1 on the pink tint. An error field's focus ring is red too, the one exception to the near-black ring.
- **Charts:** use `--pink-chart` #ED5FA4 and `--mint-chart` #36A476 (darkened just enough to pass 3:1 on white). Purple, periwinkle and coral pass as they are.
  - **Several categories in one chart:** always in this order: pink, green, purple, red, blue, then grey for "other" (Emilie, Dec 22, 2026). Pink and red are close by design, and so are blue and purple, so those pairs never sit next to each other. In a chart, red is a plain colour, not a warning.
  - **One subject per card** (backstage): visits purple, resources pink, pages periwinkle, subscribers mint.
- **Pen ink `--ink-pen` #284283** (navy) is for handwritten titles and hand-drawn arrows.
- **No brand colour as small text on `--bg`**, except purple and deep pink. Pink, mint, periwinkle and coral all fail contrast.

### Tags and pills
- **Recipe:** tint fill + `1px solid` outline in the full brand colour + `--dark` text. Soft colour for telling things apart, never bold fills.
- **One label, one look:** the same label always looks the same everywhere.
- **Never wrap:** tags, pills and pill buttons always stay on one line (`white-space: nowrap`).
- **Vault labels:**
  - Made by me → pink
  - Tried & true → mint
  - Testing → periwinkle
  - Caught my eye → purple
  - Needs email → neutral (`--off-white` fill, `--line` outline)
- **Home case study pills** are neutral (white, grey outline).
- **Search "mentions" chip** (newsletters search, Emilie, Dec 21, 2026): neutral like the home pills: white, a `--line` outline (the card stroke), `--dark` text, a lock for locked browsers. One chip per word ("mentions usability", then "interviews"), so nothing is cut off on a phone.
- **Search highlights** (Emilie, Dec 21, 2026): matched words use the browser's own find-in-page yellow (`mark.search-hit` in `styles.css`: the `Mark` and `MarkText` system colours), not a brand colour, so they read as highlighted text, the way Ctrl+F shows it. The one place a non-brand colour is allowed.

### Focus
- Focus rings and selected outlines are 2px near-black (`--focus`), on every element.

## Type
- **Font:** ITC Avant Garde Gothic (licensed), self-hosted from `brand_assets/Typography/`. Book and Demi load from rebuilt `.woff2` files, because the original CE `.otf` files fail in Chrome.
- **Not Avant Garde:** handwritten titles (system handwriting stack) and code (monospace).
- **No Google Fonts.**

| Token | Size | Weight | Use |
|---|---|---|---|
| `--fs-h1` | 72 / 56 / 44px | Bold 800 | One per page |
| `--fs-h2` | 28 / 24px | Bold 800 | Section titles |
| `--fs-h3` | 20px | Bold 800 | Card titles (real `<h3>`s) |
| `--fs-h4` | 17px | Bold 800 | Small headings |
| `--fs-lead` | 20px | Book 400, `--text-2` | Intro paragraph under a title (a `<p>`) |
| `--fs-body` | 17px | Book 400, line-height 1.75 | Body text |
| `--fs-small` | 14px | Book 400 (Demi 700 for buttons and links) | Meta, descriptions |
| `--fs-label` | 12px | Book 400, caps, letter-spaced | Labels |

- Never add a size. Use a token.
- **Heading sizes step, they never scale fluidly.** `--fs-h1` is 72px from 1024px wide, 56px from 640px, and 44px below. `--fs-h2` is 28px, then 24px below 640px.

### Lowercase voice
Write it into the HTML text, not CSS, so names keep their capitals.
- **Lowercase:** headings h1–h4, menu and footer links, the resources sidebar, filter pills, "emilie mazurek", "the vault".
- **"the vault" is always lowercase** (Emilie, Dec 21, 2026: "It's just my vault", not a product name): in body text, buttons, page titles, search descriptions, labels and emails too. A sentence that starts with it capitalizes only the first letter ("The vault is yours").
- **Keep capitals:**
  - brand, product, company and people names as officially written (Claude, Figma, Lyssna, VEERUM, Barstool Sports Store)
  - acronyms (UX, AI, PDF, ATS, ROI, KPIs)
  - the pronoun "I"
  - titles of other people's work
- **Caps labels** stay caps.

## Shape and space
- **Corners (3 tokens only):**
  - `--radius-sm` 8px: buttons, inputs, icon tiles, code, sidebar rows
  - `--radius-card` 16px: cards, images, panels
  - `--radius-pill`: tags, labels, filter pills and filter dropdowns; buttons only in special cases
  - Circles use 50%.
- **Spacing (6 steps only):** `--space-xs` 8 · `--space-s` 16 · `--space-m` 24 · `--space-l` 32 · `--space-xl` 48 · `--space-section` 64–96 between page sections.
  - Pill, button, input and tag padding stay inside each component.
- **Menu clearance:** page tops use `calc(var(--nav-h) + …)`, where `--nav-h` is 64px.
- **Widths:**
  - Reading pages use `.container` (1120px).
  - Gallery pages (Resources, UX portfolios) add `page-wide` to `<body>` (1360px), with the menu and footer widened to match.
- **Page headers:**
  - **One header for every page** (`.page-hero` in `styles.css`): the same top padding, then one 20px line above the title (`.page-kicker`: a caps label, a back link, or left empty so the title still lines up), then the title and intro. So the title lands at the same height on every page, and nothing jumps when you move between them. No line under the header.
  - Side notes (like "Case studies not reviewed") go at the bottom of the page with an asterisk, not in the header.
  - **Every page title:** `--fs-h1`, Bold 800, letter-spacing -0.03em, line-height 1.0, `--dark`.
  - **Every intro:** `--fs-lead`, Book 400, `--text-2`, line-height 1.75.
  - **Exceptions:** the home desk and `/links` (their own layouts), and the private dashboard at backstage.dandydesign.ca: a slim top bar with "backstage" as the h1 at `--fs-h3`, so the numbers come first (Emilie's call, Dec 18, 2026).
  - Titles go up to `--measure-title` (75%, three of four columns). No `<br>` to force a break, unless it sets up a styled second line.
  - Intros go up to `--measure-lead` (37.5em: 750px at the 20px lead size, about 80 characters at any size, the WCAG 1.4.8 limit).
  - Titles use `text-wrap: balance` (even lines). Intros fill to the limit (`text-wrap: pretty`).
  - **Orphan rule:** an intro's last line always has at least 3 words. `nav.js` glues the last 3 words together, so they wrap as a group.
  - To keep an intro on one line, write it in about 80 characters or fewer.

## Components
- **Progressive disclosure:** only show a control when it can do something. For example, "clear" in a filter menu appears once something in that menu is picked.
- **Cards:** always white with a `--line` border.
  - Hover: border goes `--text-3` plus `translateY(-3px)`.
  - No drop shadows. Shadows only on floating layers (menus, modals).
- **Overlays** behind the one thing in focus (the Vault popup, the locked Vault's email band): `--scrim` (near-black at 50%) plus a `--scrim-blur` 3px blur, always together, so every focus state looks the same (Emilie, Dec 20, 2026).
- **Every clickable link is `--dark`** (menu, footer, section menus, "view →", arrow links). Never a grey link or CTA unless Emilie asks. Grey is for text you read, not text you click.
  - **The one exception: links in small print** (the "Privacy" link under a form's button, Emilie, Dec 21, 2026) take the grey of the text around them, Book weight, always underlined so they still read as links. Hover and press thicken the underline.
- **Arrow text links** ("← back to the vault", "Get the skill →"): `.text-link`. Demi, `--dark`. Hover and press add an underline (4px offset), the same as the sort menu. The weight never changes. On a card, only the link itself underlines, not the whole card hover.
- **Never a popup over a popup, or over a card that's already asking** (Emilie, Dec 23, 2026): the next step ("check your inbox", "you're almost in") replaces what's in the card or popup they're in.
- **Form fields:** never placeholder text inside a field (it reads as already filled in). **The one exception is a search box** (Emilie, Dec 21, 2026): no label above it; the words sit inside as a placeholder (`--text-3`), with a screen-reader-only label. A visible label goes above the field; hints, errors and small print go below it. A form's button always goes under its field, full width, never joined to the field (Emilie's rules, Dec 20, 2026).
- **Buttons:** rounded rectangles by default (`--radius-sm`, 8px), the same shape as inputs and the search box. Pill buttons only in special cases. The main button is solid near-black; the secondary button is white with a `--line` outline. The tertiary button (`.vp-link`, Emilie, Dec 23, 2026) is the same width with centred `--dark` text and no fill; hover brings a soft grey fill (near-black at 7%), pressed 13%.
- **Icon buttons** (close ×, mobile menu, cards-per-row picker): the pattern is the UX portfolios column picker. A 40px square with 8px corners (`--radius-sm`), no border and no fill, just the icon. Hover: `--off-white` fill and the icon goes `--dark`. Press: scale to 0.95. Focus: the 2px `--focus` ring. Selected (where there is one): white with a 1.5px `--dark` inset outline. On a dark surface (the toast), hover is a faint white fill instead.
- **Close (×) buttons** follow the icon button pattern. Where it sits beside content, the top of the icon lines up with the top line of that content (e.g. the top of the first tag or the title).
- **Menu:** on every page. Rainbow logo, then work · about · community · resources, all lowercase, no button.
  - The background fades in with scroll (`--nav-p`, set by `nav.js`): clear at the top, solid `--bg` once content scrolls under it, no bottom line.
  - Home only: hidden over the desk, and it slides in after.
  - Over the About hero photo: a dark scrim with white logo and links, fading to the normal colours across the last 140px of the photo.
- **Filter toolbar** (UX portfolios, Resources; styles in `styles.css`): filter dropdowns with checkboxes on the left (a count badge when something is picked, "clear" in each menu, and a "clear all" link after the dropdowns once any filter is on); "showing N" | sort menu on the right. Labels lowercase.
- **Side menus** (Resources): 38px rows that touch (no gap). Hover is a 1.5px `--line` outline, no fill; pressed goes `--text-3`. Selected row is `--beige` with bold text and never shows hover or pressed, since it is the page you are on.
- **Footer** on every page: work · about · community · resources · links. `/links` is in the footer only.
- **Case studies:** each one's colour only shows on the "Next case study" bar (`card-pink` Barstool, `card-mint` Proposify, `card-purple` Max Retail, `card-periwinkle` VEERUM). A full case study rework is planned.

## Assets (`brand_assets/`)
- `Emilie rainbow@3x.png`: menu logo.
- `Emilie Black@3x.png`: footer logo (inverted to white), and the white menu logo over photos.
- `Rainbow Favicon Bold@3x.png`: favicon.
- `images/DSC03735.jpg`: hero headshot (full-body swing photo).
- `images/DSC03711.jpg`: alternate headshot (closer crop, golden hour).
