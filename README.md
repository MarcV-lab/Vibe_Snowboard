# Snowboard Downhill

A complete endless-runner snowboarding game built with **HTML5 Canvas** and **vanilla JavaScript** — zero dependencies, zero build step.

## Play

Open `index.html` in any modern browser. That's it.

Or serve it locally:

```bash
npx serve .
# or
python3 -m http.server 8080
```

## Controls

| Input | Action |
|-------|--------|
| `←` `→` / `A` `D` | Carve left / right |
| `↑` / `W` / `Space` / Tap | Jump (ollie) |
| Swipe (touch) | Carve |
| `M` | Mute / unmute |

## Features

- **Procedural terrain** — endless rolling slope generated from layered sine waves
- **Procedural audio** — all sound effects synthesized at runtime via Web Audio API (wind, carve, jump, crash, boost, combo)
- **Obstacles** — pine trees, rocks, and golden boost arrows
- **Combo system** — chain near-misses, big airs, and boosts for score multipliers
- **Particle effects** — snow spray, crash debris, boost sparkles, score popups
- **Day/night cycle** — sky gradient and stars shift over time
- **Parallax mountains** — three depth layers for a sense of speed
- **High-score tracking** — persisted in `localStorage`
- **Responsive** — works on desktop and mobile (touch controls)
- **Difficulty ramp** — speed and obstacle density increase with distance

## File Structure

```
index.html          — canvas shell + UI overlays (menu, HUD, game over)
css/style.css       — full-screen layout, HUD, overlays, responsive
js/main.js          — entry point, fixed-timestep game loop (120 Hz physics)
js/game.js          — state machine, scoring, combos, collisions, difficulty
js/input.js         — keyboard + touch input tracking
js/audio.js         — procedural sound effects (Web Audio API)
js/terrain.js       — procedural heightmap generation and streaming
js/player.js        — snowboarder physics: carve, jump, crash
js/obstacles.js     — obstacle spawning, pooling, collision detection
js/particles.js     — pooled particle system (snow, debris, sparkles, text)
js/renderer.js      — all canvas drawing (sky, mountains, terrain, entities)
```

## Scoring

- **Distance** — passive score as you ride (scales with combo)
- **Near miss** — skim past a tree or rock: `+15` and combo +1
- **Big air** — jumps over 0.6s: bonus points scaled by air time
- **Boost** — grab a golden arrow: `+50`, temporary speed boost, combo +1
- **Combo multiplier** — each combo level adds `+25%` to event scores

## Game Balance

All speeds and distances scale proportionally to screen width, so the game
feels identical on a phone (400px) and a desktop (1920px):

| Parameter | Formula | 400px (phone) | 1200px (desktop) |
|-----------|---------|---------------|-------------------|
| Base speed | `width × 0.18` | 72 px/s | 216 px/s |
| Screen anchor | `width × 0.28` | 112 px | 336 px |
| Lane width | `width × 0.12` | 48 px | 144 px |
| Reaction time | `(width − anchor) / speed` | ~4s | ~4s |
| Obstacle gap | `speed × 2.5–5.0` | 2.5–5s apart | 2.5–5s apart |
| Max speed | `base × 1.6 + boost` | ~150 px/s | ~450 px/s |
| Carve speed | full lane in 0.4s | responsive | responsive |

## Tests

```bash
node test.js
```

41 tests covering: terrain generation, player physics (jump arc, carving,
crash), proportional scaling regression tests, obstacle spawning and
collision detection, particle pooling, and full game balance simulations
(idle survival time, AI dodging survivability, speed bounds).

## License

MIT
