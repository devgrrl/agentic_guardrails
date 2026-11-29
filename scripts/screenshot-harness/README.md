# Renderer harness

Runs the **real renderer** in headless Chrome to generate `docs/screenshots/` and to scan
the live DOM for layout and accessibility defects. Development tooling — none of it is
part of the shipped app.

Why a browser: the renderer is an ordinary Vite app, so it can run outside Electron.
That makes captures deterministic (fixed viewports, forced outcomes, retina scale) and
avoids screen-scraping a live desktop window.

- `demo.html` — mounts the renderer with a mock `window.api`. The **game domain is the
  real one**: it imports `src/main/game/rules.ts` and `config.ts`, so the paytable, odds,
  RNG weights and payouts on screen are exactly what ships. Only SQLite persistence is
  mocked (in-memory balance, a seeded spin log, and a snapshot of the real leaderboard).
  `window.__demo.force([...])` pins the next spin so a jackpot can be captured on demand.
- `vite.demo.config.mts` — serves the project root on port 5199.
- `capture.mjs` — drives Chrome with puppeteer-core: types a name, spins, opens each
  modal, cycles all three themes, and shoots both layouts and both machines. 21 images.
- `clip-check.mjs` — walks every element across seven viewports (360x680 to 1920x1080) on
  both machines and reports anything clipped or overflowing horizontally. Fails loudly if
  the app did not render, because a scan of a blank page finds no clipping and would
  otherwise report clean.
- `a11y-check.mjs` — axe-core over five application states, WCAG 2.1 AA.
- `audio-probe.mjs` — renders the shipped synth into an `OfflineAudioContext` and reports
  peak, RMS and spectral balance. Audio was measured rather than eyeballed; this is how a
  mute bug was found, where the echo send bypassed the master gain.

## Running it

```bash
npx vite --config scripts/screenshot-harness/vite.demo.config.mts   # terminal 1, port 5199
npm i puppeteer-core --no-save                                      # terminal 2

yarn screenshots     # capture.mjs
yarn test:layout     # clip-check.mjs
yarn test:a11y       # a11y-check.mjs
```

Chrome is found at a default Windows path; override with `CHROME_PATH=...`.

## What the mock does and does not cover

`demo.html` mirrors the engine's stake and affordability arithmetic so the controls
behave, but it is a mock, and a mock can disagree with the engine. It switches machines by
reloading the page, which remounts every panel — that blind spot hid a paytable that
failed to re-read on an in-place machine switch. Behaviour that depends on *not*
remounting has to be covered in `tests/renderer/`, not here.
