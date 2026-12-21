---
paths: ["**/*.html", "**/*.css", "nav.js"]
---
# UI check before showing Emilie a change

Measure on the rendered preview (computed values, not the code), at 1280px and 390px wide. Fix anything off before showing her.

## Alignment
- Things in a row share a top or centre line, including when they wrap.
- Page headers: the title and toolbar land at the same height on every page that shares the layout.

## Responsive (Emilie, Dec 20, 2026)
- Measure every touched page at 320, 375, 390, 640, 768, 900, 1024, 1280 and 1440 wide, not only 1280 and 390. No sideways scroll, nothing clipped or squeezed (WCAG 1.4.10).
- Phones (under 640): controls in one column, full width, at least 44px tall (Apple's touch target; Google's is 48). Dropdowns never sit side by side on a phone.
- In-between widths get a planned layout (fixed columns or rows), never whatever flex-wrap happens to produce.
- Things that wrap still line up: same heights in a row, left edges on one line, chips the same width as the controls under them.

## Spacing
- Gaps on both sides of a divider are equal. No hidden padding on text-only controls.
- Use spacing tokens only (BRAND.md).

## States
- Every interactive element has hover, focus-visible and pressed.
- Hover only on things that do something. The selected/current item shows no hover.
- Nothing shifts or resizes on hover or press.

## Progressive disclosure
- A control only shows when it can do something ("clear" appears once something is picked).

## Colour and type
- Every link and CTA is `--dark`. Never grey unless Emilie asks.
- Sizes and weights come from tokens. Headings step at breakpoints, never fluid.

## Consistency
- Reuse the shared components in `styles.css` (page header, filter toolbar, arrow link). No page-only copies.
- If a fix applies to a pattern, apply it everywhere the pattern appears, and say where.

## Before saying it's done
- Run axe.
- Say what you measured, not just what you changed.
