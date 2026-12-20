# AGENTS.md

Guidance for agents working in this repository.

## Project Overview

Fantasy Realms hand scorer for the base game and Cursed Hoard expansions. Static web app, no build step, hosted on Vercel at `https://fantasy.kvn.pt/`.

Pushes to `main` in `kputrajaya/fantasy` deploy through Vercel. After changing CSS/JS assets in `index.html`, bump the `?v=N` query string on all asset references to bust caches.

## Development

No package manager or build process for the app. Runtime dependencies are only the local files. Serve locally with:

```bash
python -m http.server
# or
npx serve .
```

Tests live in `tests/` and use Node + jsdom:

```bash
cd tests
npm install
npm test
```

`npm test` runs `test.js`, `test-expansions.js`, `test-url.js`, and `test-reference.js`.

## Architecture

- **`index.html`** — page markup, topbar icons/buttons, panels, settings/modal dialog elements
- **`app.js`** — UI state, selection/optimization, URL sync, dialogs, rendering
- **`card-details.js`** — human-readable card tooltip/detail text
- **`app.css`** — all styling, tokens and responsive rules
- **`engine/`** — vendored Fantasy Realms scoring engine (`deck.js`, `discard.js`, `hand.js`); keep engine files byte-identical. Apply behavior at the app layer.
- **`vercel.json`** — response security headers
- **`tests/`** — jsdom UI/state/URL edge-case tests + engine-oracle differential edge cases

## State & URL Rules

- Modes are `core`, `suits`, `items`, `both`; URL encodes them explicitly as `m=b|s|i|a`.
- Player count (`2`–`6`) is always serialized explicitly as `p=N`.
- First open shows the Settings modal only when `m` or `p` is blank. Current values are auto-selected and serialized immediately; modal is dismissible with Done/backdrop/Escape. Refresh shows modal only if either remains blank.
- Cards/items/discards in URL use physical card numbers `1`–`95`:
  - `1`–`55`: base cards (with active Suits replacements resolved from base numbers)
  - `56`–`71`: Cursed Hoard suits regular cards
  - `72`–`95`: cursed items
- URL params: `m`, `p`, `c` hand regular cards, `i` items, `d` discard (`d` only in Suits/All). Manual action choices are intentionally not serialized.
- URL loading loads items before regular cards so Portal can raise the hand limit to 9.
- `updateUrl()` skips `history.replaceState` when query is unchanged.
- Add dialog parses non-digits as separators, ignores invalid/duplicate/existing/out-of-mode cards, removes a matching discarded card, trims overfull hand by last-added. **Add never changes mode.**
- Mode changes preserve valid cards, migrate replacement cards, trim invalid ones, clear actions, and clear discard when leaving Suits.
- Reset clears hand/items/discard while preserving mode and player count.
- Hidden promo: `FR55P` via `DISABLED_CARD_IDS`.
- Discard cap: 30. Hand hard cap: 9. Discard panel/control shown only when a discard-reading card is selected.

## Optimizer

- Action cards: `FR51`, `FR52`, `CH22`, `CH23`, `FR53`, `FR09`, `FR49`, `CH08`.
- Pipeline: `pruneOptimizationOptions()` → `finalizeOptimizationPaths()` → `chooseOptimizationStrategy()` → `executeOptimization()`.
- Exact threshold: `AUTO_OPTIMIZE_LIMIT = 50000` pruned paths. Exact search enumerates all pruned valid paths; completeness relies on copy-dedupe/pruning equivalence with engine semantics.
- Copy dedupe (Shapeshifter/Mirage): keep hand-referenced names, skip unreferenced hand names, keep 1 generic representative per allowed suit. Applies to exact and beam.
- Island options are dynamic per prior action combo (`FR09` always last); path counting accounts for Book/copy/Doppelgänger interactions.
- Beam fallback: `BEAM_WIDTH = 100`, two passes — Island-lookahead ranking + raw-score ranking — picks higher final score. Beam is heuristic; toast warns max not guaranteed.
- All optimization async, yielded in `AUTO_CHUNK_BUDGET_MS = 8` slices. This matters for UI responsiveness.
- Known worst beam hand has 4,580,280 pruned paths; exhaustively evaluated max score 227 (same hand as worst beam URL).
- Exact max known is 49,984 paths (< threshold); true exact max is bounded by 50,000.

## UI Conventions

- Shared width caps: page/topbar 960px; card tooltip 480px; toast 320px; Settings/Add/Reset modals 320px.
- Topbar buttons are icon-only circles (`2.1rem`), keep `aria-label` + `title`.
- Action dropdown chips and selected pill point badges hidden until hand is full; dropdowns disabled while optimizing. While optimizing, points show `…`; `X / 7` never shows ellipsis (initial hidden empty span avoids 0 flash).
- Clicking action/settings label text must not open dropdowns (do not use wrapping `<label for>`).
- Focus states use border-color change, not outer outline.
- Score total shows `…` while optimizing.
- Toast: max 3 lines (`Options optimized.`, optional beam note, optional discard-empty note), 4s duration, 200ms fade, no player-count reminder. Background `var(--panel)`, shared `--modal-border` / `--modal-shadow`, fixed radius `1.05rem`.
- Modals share `--modal-border` + `--modal-shadow`. Shared modal manager handles focus trap, inert background, scroll lock, focus restore, Escape/backdrop.
- Mode/player count rows use `<div>` + label `<span>`; selects have `aria-label`.
- Keep card/item/discard pill padding visually balanced; current horizontal `0.5rem` vs `var(--pill-py)` vertical in fixed-height pill.
- Remove `backdrop-filter` from sticky topbar to keep scrolling cheap.
- Scroll handler early-exits unless press/hover/tooltip active; passive capture listener.

## Tests

- `tests/helpers.js` loads `index.html` with jsdom, including shadow-root dialogs and async optimizer waits. Prefer real DOM interactions.
- `test-reference.js` loads the engine in a separate VM context and compares a fixed set of edge-case app scores to the engine oracle.
- UI text/behavior assertions may intentionally encode current wording (e.g. modal descriptions, toast lines); update affected tests when changing behavior.
- Known test runtime is dominated by beam optimizer cases.
