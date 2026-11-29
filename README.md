# Gravity Seed

[![Make Minecraft entry](https://make.fun/badge/make-minecraft-01.svg)](https://make.fun/bounty/make-minecraft-01)
[![Rank](https://make.fun/badge/make-minecraft-01/GXX-GXF/gravity-seed-voxel/rank.svg)](https://make.fun/bounty/make-minecraft-01)
[![Reward](https://make.fun/badge/make-minecraft-01/GXX-GXF/gravity-seed-voxel/reward.svg)](https://make.fun/bounty/make-minecraft-01)

A first-person voxel sandbox built for [make.fun's Make Minecraft (with a twist!) bounty](https://make.fun/bounty/make-minecraft-01). You wake on a small floating island with a broken bridge, three crystal shards and a gold gate that stays sealed until you hold all three.

The twist: **gravity seeds**. Harvest a glowing seed, plant it, and when it roots the world turns over — you fall *up* onto the inverted island hanging overhead. Its underside is grass, its trees grow downward, and the third shard waits there. Plant another seed on the ceiling to fall back down. Mine turf, stone, wood, leaf, sand and crystal to bridge the gap and build your way to the gate.

Everything is drawn with hand-written WebGL and every sound is synthesised with WebAudio. No images, no audio files, no libraries and no network requests: `game/` is the whole game.

## Play

```sh
node serve.ts
```

Then open <http://localhost:8080>. `?shot=title|play|twist|win` stages the screenshot scenes.

## Controls

| Input | Action |
| --- | --- |
| `W` `A` `S` `D` | Move |
| Mouse | Look (click the canvas to lock the pointer) |
| `Space` | Jump |
| Left click | Mine a block, or harvest a seed |
| Right click | Place the selected block, or plant a seed |
| `1`–`7` / mouse wheel | Choose a hotbar slot (`7` is the seed) |
| `R` | Restart |
| `Esc` | Release the pointer |

## Layout

- `game/` — the static game: `index.html` and ES modules split by job (`world`, `physics`, `player`, `mesher`, `renderer`, `gravity`, `shots`, …).
- `screenshots/` — four real 1280×720 captures of the game, title, play, twist and win.
- `shots.json` — the scene behind each screenshot.
- `main.ts` — copies `game/` and `screenshots/` to the output directory and writes `out/dossier.json` with `vendor/makefun-game.ts`.
- `serve.ts` — a local static server for `game/`.
