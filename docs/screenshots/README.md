# Screenshots

All captured from the real renderer at 2x scale, driven in headless Chrome. The renderer
is an ordinary Vite app, so it runs outside Electron: the game domain (`src/main/game`)
is imported directly, meaning every paytable value, odds figure and payout shown is the
shipped math. Only SQLite persistence was mocked, and spin outcomes were pinned where a
specific result was needed (that is how the 1-in-15,625 jackpot shot exists).

The harness ships with the repository ([scripts/screenshot-harness/](../../scripts/screenshot-harness/)),
so every image here can be regenerated and checked against the code rather than taken on
trust: `yarn screenshots`.

These are visual evidence, not integration evidence. End-to-end
`Electron -> preload -> IPC -> engine -> SQLite` behaviour is covered by
`tests/integration/`; domain behaviour by `tests/game/`; and what the components do with
an engine result by `tests/renderer/`.

## Wide layout (1600x1000)

| Shot                        | State                                                                         |
| --------------------------- | ----------------------------------------------------------------------------- |
| `01-name-entry.png`         | Player name entry — the session starts here                                   |
| `02-wide-idle.png`          | Dashboard at rest: paytable + leaderboard sidebar, cabinet, `PLAY 10 CREDITS` |
| `03-wide-win.png`           | A pair pays: winning reels lit, confetti, WINNER PAID meter                   |
| `04-wide-jackpot.png`       | 3x terminal — 1 in 15,625, +500, gold confetti and cabinet flash              |
| `04b-wide-bet-5x.png`       | Stake at 5x: every payout on the table scaled, odds unchanged, BET 50         |
| `05-wide-spinning.png`      | Mid-spin: reels blurred, payline pulsing, SPIN locked                         |
| `18-extended-idle.png`      | The five-reel machine: 5x3 grid, five numbered paylines, 50-credit stake      |
| `19-extended-line-win.png`  | A left-to-right run of three on line 2, the winning line lit                  |
| `20-extended-two-lines.png` | Two lines bought of five: lines 3-5 dark in the window, BET down to 20        |
| `06-wide-auto-armed.png`    | AUTO switch on, 5 spins queued, count badged on SPIN                          |
| `07-wide-log-modal.png`     | SPIN.LOG modal over the blurred cabinet                                       |
| `08-wide-pirate.png`        | Pirate theme                                                                  |
| `09-wide-space.png`         | Space theme                                                                   |
| `10-wide-game-over.png`     | Out of credits: reset / insert / new game                                     |

## Compact layout (900x950)

Below ~1024px the sidebar panels collapse and their launchers move into a rail inside the
reel window.

| Shot                               | State                                            |
| ---------------------------------- | ------------------------------------------------ |
| `11-compact-win.png`               | Cabinet only, icon rail at the left of the reels |
| `12-compact-paytable-modal.png`    | Paytable with odds per combination               |
| `13-compact-log-modal.png`         | Spin log                                         |
| `14-compact-leaderboard-modal.png` | Top 10 by winnings                               |
| `15-compact-pirate.png`            | Pirate theme                                     |
| `16-compact-space.png`             | Space theme                                      |
| `17-compact-game-over.png`         | Game over                                        |

## What these are for

The same harness runs two scans over the same renderer, which is where most of their
value has come from:

- `yarn test:layout` — every element, across seven viewports from 360x680 to 1920x1080,
  on both machines. Reports 0 clipped or horizontally overflowing elements. It found
  clipped meter digits at 1366x768, and a paytable that overflowed sideways rather than
  clipping.
- `yarn test:a11y` — axe-core against WCAG 2.1 AA over five application states. Reports
  0 violations. It caught the paytable becoming an unreachable scroll region the moment
  the sidebar layout changed.

Treat the images as observation and the scans as evidence. A screenshot shows what the UI
did once, at one viewport, under one forced outcome — genuinely useful for catching what
tests do not, and proof of nothing on its own.

## No hero video

There is deliberately no `docs/demo.mp4`. Screen capture of an Electron window is
awkward on Windows — ffmpeg's `gdigrab` uses BitBlt, which cannot read Chromium's
GPU-composited surface and records the window as pure black — and a video would be
weaker evidence than these stills anyway, since it cannot be diffed or regenerated
from the shipped code. Run `yarn dev` for the moving version.
