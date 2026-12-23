# BotArena — deterministic sealed-bid duel arena

Offline web app for the make.fun bounty **"Build BotArena: a replayable duel arena for autonomous bots"**.
Two bots bid for 30 delivery orders on a city map; bids are sealed integers, the lowest valid bid wins, and
the same 30 orders are played twice with the seats swapped. Everything is computed in the browser from a
seed — no network, no build step, no clock, no unseeded randomness.

## Run it

```sh
node serve.ts                          # http://localhost:8080 (game/ served statically)
MAKEFUN_OUTPUT_DIR=out node main.ts    # package game/ + screenshots/ + dossier.json into ./out
```

PowerShell: `$env:MAKEFUN_OUTPUT_DIR='out'; node main.ts`.

## Duel rules (as implemented and shown in the app)

| Rule | Value |
| --- | --- |
| Orders per duel | 30, played twice = 60 ticks; seats swap in Playing 2 |
| Order size | 1–5 CU (capacity units) |
| Price ceiling | 8–28 points per order; when ceiling ≤ cost no valid bid exists and the order goes to nobody |
| Capacity | 24 CU per bot per playing; winning an order spends its size |
| Cost | 3 points per CU (`cost = 3 × size`) |
| Bid | hidden integer or pass; valid only if `cost < bid ≤ ceiling` and capacity ≥ size |
| Winner | lowest valid bid; equal bids → **Seat A priority** (fixed, so Seat B must bid strictly lower) |
| Winner's profit | `bid − cost` |
| No valid bid | nobody wins, no capacity spent |
| Duel winner | higher combined score over both playings; equal = draw |

## Screens

- **Arena** — live duel viewer: setup (Bot X / Bot Y / seed), the rules, the city map with both couriers
  and the active order route, playback controls (0.5×–4×, step, seek), sealed bids revealed one tick at a
  time, the order book, combined totals, seed and log hash.
- **Replay** — move-by-move inspector: large seed + 16-hex SHA-256 log hash, verification badges
  (hash recomputed, re-simulation from seed identical), bid cards with validity reasons and bot notes,
  per-playing and combined scores, clickable 60-tick timeline, export JSON, import JSON, replay from seed.
- **Leaderboard** — round-robin league of all 8 built-in bots (12 seeds, both seat orders ⇒ 336 duels,
  672 playings, 20,160 order plays), 3/1/0 points, W/D/L, win %, average score, average margin, bid
  efficiency, orders won, average tick gap between wins, plus a top-4 best-of-5 playoff bracket with a
  "Run next playoff" button.
- **A/B Compare** — two bot versions against the same 3 opponents on the same 12 seeds: win rate, average
  profit (score), average margin, gap between wins, bid efficiency, delta card, two inline SVG charts
  (win rate per opponent, average margin per seed) and the top changed orders (flips vs margin changes).
- **Develop** — how to write a bot (`decideBid(botId, state)` contract), how to add one in 3 steps, the
  tuning tables of v1.0 vs v2.0, the 8-bot roster, and a paste-and-verify box for duel logs.

## Built-in bot roster

| Bot | Family | Idea |
| --- | --- | --- |
| Greedy Express v1.0 | volume | bids on every viable order at a flat 30 % shade |
| Auction Sniper v1.0 | sniper | only high-headroom orders, 55 % shade |
| Cluster Router v1.0 | routing | prefers orders near its depot or close to its previous drop-off |
| Risk-Aware Hedger v1.0 | hedge | 45 % shade, reserves capacity for the endgame |
| Adaptive Hybrid v1.0 | adaptive | shades by remaining capacity coverage and recent win momentum |
| Zufall-Fix v1.0 | chaos | seeded pseudo-random bids (5 % pass), deterministic per seed |
| Auction Sniper v2.0 | sniper | +headroom threshold, density filter, tighter/looser shading by contest |
| Adaptive Hybrid v2.0 | adaptive | smoother coverage bands, density filter, revised momentum |

## Source map (`game/`)

| File | Role |
| --- | --- |
| `index.html` | page shell: top bar, tabs, `#screen`, module script |
| `src/engine.js` | pure rules engine: orders, duel simulation, canonical JSON, SHA-256 log hash, verification |
| `src/bots.js` | bot interface, roster, tuning tables, `decideBid(botId, state)` |
| `src/league.js` | `runLeague`, `runPlayoff`, `compareVersions`, `quickMatch` |
| `src/replay.js` | `exportDuelJson`, `importDuelJson`, `verifyDuelLogJson`, `checkDuel`, `rebuildDuel` |
| `src/map.js` | canvas city map renderer `drawCityMap(canvas, view)` |
| `src/ui.js` | Arena + Replay HTML renderers and shared formatting helpers |
| `src/views.js` | Leaderboard + A/B Compare renderers and SVG charts |
| `src/develop.js` | Develop page (docs, roster, parameter tables, paste-log verify) |
| `src/main.js` | state, events, playback loop, hash router, import/export, `?shot=` scenes |
| `src/style.css` | dark theme |

## Determinism and log format

- The duel log (`botarena.duel/1`) is canonical JSON: seed, rules, bots, 30 orders, both playings with
  every bid, validity reason, bot note, winner, price, profit, capacity and score after each tick, totals.
- `hash` is the first 16 hex characters of SHA-256 over the canonical JSON (sorted keys, no whitespace)
  without the `hash` field. `verifyDuelLog` re-hashes the content and re-simulates both built-in bots from
  the seed; `importDuelJson` accepts a log only when both checks pass.
- Same seed + same bots ⇒ byte-identical export. Export → import → export is byte-identical.

## Screenshots and packaging

- `shots.json` lists the four scenes. Each is a real capture of the running app at 1280×720 JPEG:
  `1-arena.jpg` (cover), `2-replay.jpg`, `3-leaderboard.jpg`, `4-compare.jpg`.
- A scene is opened as, e.g., `/?shot=arena&seed=215&x=adaptive-hybrid-v2&y=auction-sniper-v2&tick=22`.
  `?shot=` freezes playback, renders synchronously, waits for fonts and two painted frames, then sets
  `window.__shotReady = true` (no timers, no randomness).
- `main.ts` copies `game/` and `screenshots/` into `/output` (or `$MAKEFUN_OUTPUT_DIR`) and writes
  `dossier.json` with the vendored `vendor/makefun-game.ts` `buildDossier` (source cap 160 KiB, at most 4
  screenshots, each ≤ 256 KiB). `vendor/` is untouched.
