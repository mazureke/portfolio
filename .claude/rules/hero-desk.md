---
paths:
  - "index.html"
  - "peel.js"
  - "desk_elements/**"
---

# Home page desk

The home hero is a bird's-eye desk. Its CSS and its physics script are inline in `index.html`, and its images and sounds live in `desk_elements/`. Read the script before changing any desk behaviour.

- **Items:** each draggable sits in `#deskSurface` with class `desk-item`. `data-rot` holds its base rotation in degrees, which the physics uses.
- **Push:** `pushItems` moves items away from the cursor. They stay where they land, with no spring-back. The sketchbook, the pens, the stickies and the matcha group (`.di-matcha-group`) are excluded.
- **Pens:** `penTick` rolls them along their long axis only.
- **Stickies:**
  - They're `<a class="di-sticky">` links to pages.
  - `stickyTick` wiggles (rotates) them near the cursor. They never move.
  - `peel.js` peels the bottom-right corner on hover and builds `.peel-top`, `.peel-back` and `.peel-bottom`. The matcha stain is appended into `.peel-top`, so keep that structure.
- **Matcha:**
  - Its own spring wiggle (`mTheta`/`mOmega`).
  - Hover makes a splash, and splashes leave stains on the coral sticky and the boarding pass.
  - Pushed items stop at its edge.
- **Sketchbook:**
  - 3 `.di-page-flip` pages, with `perspective` for the 3D flip.
  - Each hover flips the next page forward (and kicks the lip gloss). After 3 it flips them back in reverse, then resets (`flipStep`).
  - A flipping page gets `z-index: 99` until `animationend`.
- **Phones:** item positions are overridden with `!important` in the 1100, 768 and 480px media queries. Check all three after moving an item.
- **Reduced motion:** a `prefers-reduced-motion` block exists. Keep new motion inside it.
