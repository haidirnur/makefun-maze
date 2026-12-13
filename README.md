# EMBERVAULT — Maze of the Last Lantern

[![make.fun competition](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/c/best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/haidirnur/makefun-maze/rank.svg)](https://make.fun/c/best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/haidirnur/makefun-maze/reward.svg)](https://make.fun/c/best-maze-game-20261212-1200)

An original lantern-lit maze game built for the [make.fun](https://make.fun)
"Make the best maze game" competition
([best-maze-game-20261212-1200](https://make.fun/c/best-maze-game-20261212-1200)).

Five floors of drowned stone stand between the keeper and the ember heart.
Your lantern oil is the clock, every step is counted, and the map only fills
in where your light has actually been. Gather every ember shard on a floor
to unchain the EXIT gate, follow its beacon out, and do not let the wraiths
drink your light — each touch burns eight seconds of oil.

## How to play

- **WASD / arrow keys** — move through the maze
- **Shift** — sprint (faster, but the oil burns quicker)
- **Space** — fire a flare: light thrown wide, wraiths stunned
- **C or click the maze** — drop / lift a chalk mark on a junction
- **P** — pause · **M** — mute · **R** — restart the run
- **1 / 2 / 3** on the title screen — Keeper / Delve / Abyss difficulty

Each floor is a fresh seeded maze, larger and darker than the last, with
more wraiths hunting by corridor. Shards feed the lantern (+6s oil), the
compass needle points at the nearest shard — then at the open gate — and
the run is scored on shards, oil left, and steps taken.

## Run it

The game is static files with no build step and no network requests:

```sh
node serve.ts        # then open http://localhost:8080
```

or serve `game/` with any static HTTP server and open `game/index.html` in
desktop Chrome. `node main.ts` (with `MAKEFUN_OUTPUT_DIR` set) copies
`game/` and `screenshots/` out and writes the competition `dossier.json`.

## Layout

- `game/index.html` — the page; `game/src/` holds the game's own source,
  one job per file: `maze.js` (seeded generation + pathfinding),
  `world.js` (floors, keeper, wraiths, oil, steps, score),
  `render.js` (lantern viewport, filling map, HUD, screens),
  `input.js` (keyboard + mouse), `audio.js` (WebAudio-synthesised sound),
  `shots.js` (staged screenshot scenes), `main.js` (boot + frame loop).
- `screenshots/` — real renders of the game, cover first.
- `main.ts` — the hand-in program; `vendor/makefun-game.ts` is the kit's
  dossier library, unchanged. `serve.ts` plays the game locally.

All art is drawn in canvas code and every sound is synthesised in WebAudio —
no copied assets, names, or levels.

## License

MIT © 2026 haidirnur — see [LICENSE](LICENSE).

Built by [@haidirnur](https://github.com/haidirnur) on
[make.fun](https://make.fun) · referral code `16t6wrwd`.
