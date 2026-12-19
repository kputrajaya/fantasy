# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Fantasy Realms hand scorer - a static web app for scoring hands in the Fantasy Realms card game, including the Cursed Hoard expansions. Hosted on Vercel.

## Development

No build process. Open `index.html` directly in a browser, or serve locally:

```bash
npx serve .
# or
python -m http.server
```

No package manager needed for the app itself. Runtime dependencies are only the local files in this directory.

Tests live in `tests/` and use Node with jsdom:

```bash
cd tests
npm install
npm test
```

`npm test` runs `test.js`, `test-expansions.js`, `test-url.js`, and `test-reference.js`: UI flows, expansion modes and hand/discard caps, URL state round-trips, and a randomized differential check against the engine oracle.

## Architecture

Static files, no bundler or framework:

- **`index.html`** - page markup, toolbars, panels, settings and modal dialog elements
- **`app.js`** - UI state, selection/optimization logic, URL sync, dialogs and rendering
- **`card-details.js`** - custom card detail tooltip/dialog behavior
- **`app.css`** - all styling, tokens and responsive rules
- **`engine/`** - vendored Fantasy Realms scoring engine (`deck.js`, `discard.js`, `hand.js`); keep engine code untouched and apply UI behavior in `app.js`

### State and URL

The active game mode (`core`, `suits`, `items`, `both`) and player count persist in component state and are encoded in URL query parameters (`m`, `p`, `c`, `i`, `d`). Selections and discards use physical card numbers in the URL. Card clicks and the Add dialog mutate the same selection state; Reset clears cards, items and discard while preserving mode and player count.

### Tests

`tests/helpers.js` loads `index.html` in jsdom, including shadow-root dialogs and async optimizer waits. The tests use real DOM interactions rather than mocking app internals. `test-reference.js` loads the engine directly in a separate VM context as an oracle and compares randomized hands against the app.
