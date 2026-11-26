# Kestrel Ridge Run

[![Kestrel Ridge Run](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/bounty/best-flight-game-20261126-0057)
[![rank](https://make.fun/badge/best-flight-game-20261126-0057/chiidaichii1-boop/best-flight-game/rank.svg)](https://make.fun/bounty/best-flight-game-20261126-0057)
[![reward](https://make.fun/badge/best-flight-game-20261126-0057/chiidaichii1-boop/best-flight-game/reward.svg)](https://make.fun/bounty/best-flight-game-20261126-0057)

A bush-plane flight game for the make.fun "Make the best flight game"
bounty. Fly the Kestrel K-7 through Meridian Valley in a pseudo-3D chase
view: a river valley with pine forests, snow-capped ridges and a little
airfield at the far end, all drawn on one canvas with no libraries and no
network requests.

## The three sorties

1. **Ring Run** — fly all 8 golden rings before the fuel runs dry. Each
   ring is +100 and tops the tank up.
2. **Valley Dash** — six gates, one clock. Fastest clean run wins, with a
   time bonus on top of the gate points.
3. **Runway Landing** — thread three guide rings down to the threshold,
   then grease the Kestrel onto Runway 27: wings level, gentle descent,
   slow enough, inside the strip. Landing quality decides the bonus.

## Flying it

- **W / S** — throttle up / down (Shift full, Ctrl idle)
- **A / D** or **← / →** — bank, which turns the nose
- **↑ / ↓** — pitch (climb / descend)
- **Mouse** — steer toward the cursor too; the plane banks toward it
- **P** pause · **R** restart the sortie · **T** mission list · **M** mute

Fuel drains with throttle, so a sortie is a decision: push for the next
ring or nurse the tank home. Below flying speed the wing stops lifting and
the Kestrel sinks; the ridge walls and the valley floor are not forgiving.
The HUD shows airspeed, altitude, heading on a compass tape, vertical
speed, and a lit instrument panel with airspeed, altimeter, attitude,
heading and fuel gauges.

## Sounds

Everything is synthesised with WebAudio — an engine drone that follows the
throttle, wind that follows the speed, ring chimes, a low-fuel alarm and a
landing thud. No audio files ship with the game.

## Playing locally

```sh
node serve.ts
# open http://localhost:8080 in a desktop browser
```

## Handing it in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` copies `game/` and `screenshots/` to the output directory and
writes `dossier.json` with the vendored make.fun library.

## Layout

- `game/index.html` — the page; loads `src/main.js` as a module
- `game/src/main.js` — game loop, states, screenshot staging
- `game/src/terrain.js` — Meridian Valley: centre line, floor, ridges,
  river, trees, runway
- `game/src/plane.js` — the Kestrel K-7 flight model and its drawing
- `game/src/render.js` — the pseudo-3D chase-view renderer
- `game/src/hud.js` — HUD, lit instruments, title and end screens
- `game/src/missions.js` — the three sorties, rings and landing checks
- `game/src/input.js` — keyboard and mouse controls
- `game/src/audio.js` — synthesised WebAudio sounds
- `game/src/rng.js` — seeded random helpers
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged
- `screenshots/` — real renders of this game's own code
