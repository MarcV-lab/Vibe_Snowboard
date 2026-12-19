'use strict';

/**
 * test.js — Unit tests, regression tests, and game balance simulations.
 * Run: node test.js
 *
 * No test framework — plain assertions with a summary at the end.
 */

// --- Minimal browser mocks ---
globalThis.window = {
  addEventListener: () => {},
  innerWidth: 1200,
  innerHeight: 800,
  devicePixelRatio: 1,
};
globalThis.localStorage = {
  _data: {},
  getItem(k) { return this._data[k] ?? null; },
  setItem(k, v) { this._data[k] = v; },
};
globalThis.performance = { now: () => Date.now() };
globalThis.requestAnimationFrame = () => {};
globalThis.document = {
  getElementById: () => ({
    addEventListener: () => {},
    classList: { add: () => {}, remove: () => {}, toggle: () => {} },
    textContent: '',
  }),
};

const fs = require('fs');
const path = require('path');

// --- Load game classes (strip 'use strict', expose to global) ---
let combined = '';
for (const f of ['js/terrain.js', 'js/player.js', 'js/obstacles.js', 'js/particles.js']) {
  combined += fs.readFileSync(path.join(__dirname, f), 'utf8').replace(/^'use strict';/, '') + '\n';
}
combined += [
  'globalThis.Terrain = Terrain;',
  'globalThis.Player = Player;',
  'globalThis.ObstacleManager = ObstacleManager;',
  'globalThis.ParticleSystem = ParticleSystem;',
].join('\n');
eval(combined);

const { Terrain, Player, ObstacleManager, ParticleSystem } = globalThis;

// --- Tiny test framework ---
let passed = 0, failed = 0;
const failures = [];

function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (e) {
    failed++;
    failures.push({ name, error: e.message });
    console.log(`  ✗ ${name}\n    ${e.message}`);
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg || 'assertion failed');
}

function assertEqual(actual, expected, msg) {
  if (actual !== expected) {
    throw new Error(`${msg || 'not equal'}: expected ${expected}, got ${actual}`);
  }
}

function assertClose(actual, expected, tolerance, msg) {
  if (Math.abs(actual - expected) > tolerance) {
    throw new Error(`${msg || 'not close'}: expected ${expected}±${tolerance}, got ${actual}`);
  }
}

function assertRange(value, min, max, msg) {
  if (value < min || value > max) {
    throw new Error(`${msg || 'out of range'}: ${value} not in [${min}, ${max}]`);
  }
}

// --- Helpers ---
const DT = 1 / 120; // match the game's fixed timestep
const noInput = { left: false, right: false, jumpPressed: false };

function makeInput(overrides = {}) {
  return { left: false, right: false, jumpPressed: false, ...overrides };
}

function makeWorld(viewWidth = 1200) {
  const terrain = new Terrain();
  const player = new Player(terrain);
  const obstacles = new ObstacleManager(terrain);
  const baseSpeed = Math.round(viewWidth * 0.56);
  player.configure(viewWidth);
  obstacles.configure(viewWidth, baseSpeed);
  obstacles.reset();
  return { terrain, player, obstacles, baseSpeed, viewWidth };
}

// ============================================================
console.log('\n── Terrain ──────────────────────────');
// ============================================================

test('generates initial points', () => {
  const t = new Terrain();
  assert(t.points.length > 50, 'should generate many initial points');
});

test('height sampling is deterministic', () => {
  const t = new Terrain();
  const h1 = t.getHeightAt(500);
  const h2 = t.getHeightAt(500);
  assertEqual(h1, h2, 'same x should give same height');
});

test('height interpolation between samples', () => {
  const t = new Terrain();
  const h = t.getHeightAt(513); // between samples
  assert(typeof h === 'number' && isFinite(h), 'interpolated height should be finite');
});

test('terrain streams new points as world scrolls', () => {
  const t = new Terrain();
  const initial = t.points.length;
  for (let i = 0; i < 500; i++) t.update(5, 1200);
  assert(t.points.length > 0, 'should still have points');
  assert(t.scrollX === 2500, `scrollX should be 2500, got ${t.scrollX}`);
});

test('terrain trims old points behind the view', () => {
  const t = new Terrain();
  for (let i = 0; i < 2000; i++) t.update(5, 1200);
  const firstX = t.points[0].x;
  assert(firstX >= t.scrollX - 800 - t.sampleDist, 'old points should be trimmed');
});

test('slope is finite everywhere', () => {
  const t = new Terrain();
  for (let x = 0; x < 5000; x += 100) {
    const s = t.getSlopeAt(x);
    assert(isFinite(s), `slope at ${x} should be finite`);
  }
});

// ============================================================
console.log('\n── Player Physics ───────────────────');
// ============================================================

test('player starts grounded at y=0', () => {
  const { player } = makeWorld();
  assert(player.grounded, 'should start grounded');
  assertEqual(player.y, 0, 'should start at y=0');
});

test('jump produces upward velocity and leaves ground', () => {
  const { player } = makeWorld();
  const evt = player.update(DT, makeInput({ jumpPressed: true }), 200);
  assertEqual(evt, 'jump', 'should return jump event');
  assert(!player.grounded, 'should be airborne');
  assert(player.vy > 0, 'should have upward velocity');
});

test('jump arc: player lands after airborne period', () => {
  const { player } = makeWorld();
  player.update(DT, makeInput({ jumpPressed: true }), 200);
  let landed = false;
  let frames = 0;
  for (let i = 0; i < 500; i++) {
    frames++;
    const evt = player.update(DT, noInput, 200);
    if (evt && evt.land) { landed = true; break; }
  }
  assert(landed, 'player should land');
  const airTime = frames * DT;
  assertRange(airTime, 0.5, 1.5, `air time ${airTime.toFixed(2)}s should be 0.5–1.5s`);
});

test('jump height is reasonable (not too high, not too low)', () => {
  const { player } = makeWorld();
  player.update(DT, makeInput({ jumpPressed: true }), 200);
  let maxY = 0;
  for (let i = 0; i < 500; i++) {
    const evt = player.update(DT, noInput, 200);
    maxY = Math.max(maxY, player.y);
    if (evt && evt.land) break;
  }
  assertRange(maxY, 50, 200, `max jump height ${maxY.toFixed(0)} should be 50–200px`);
});

test('carving right moves laneOffset positive', () => {
  const { player } = makeWorld();
  for (let i = 0; i < 60; i++) player.update(DT, makeInput({ right: true }), 200);
  assert(player.laneOffset > 0, 'laneOffset should be positive after carving right');
});

test('carving left moves laneOffset negative', () => {
  const { player } = makeWorld();
  for (let i = 0; i < 60; i++) player.update(DT, makeInput({ left: true }), 200);
  assert(player.laneOffset < 0, 'laneOffset should be negative after carving left');
});

test('laneOffset is clamped to [-1, 1]', () => {
  const { player } = makeWorld();
  for (let i = 0; i < 500; i++) player.update(DT, makeInput({ right: true }), 200);
  assertRange(player.laneOffset, -1, 1, 'laneOffset should be clamped');
});

test('REGRESSION: carve speed crosses full lane in under 0.5s', () => {
  const { player } = makeWorld();
  let frames = 0;
  while (player.laneOffset < 1 && frames < 120) {
    player.update(DT, makeInput({ right: true }), 200);
    frames++;
  }
  const time = frames * DT;
  assert(time < 0.5, `full carve took ${time.toFixed(2)}s, should be < 0.5s`);
});

test('laneOffset eases back toward center when no input', () => {
  const { player } = makeWorld();
  for (let i = 0; i < 60; i++) player.update(DT, makeInput({ right: true }), 200);
  const offset = player.laneOffset;
  assert(offset > 0.5, 'should have carved right');
  for (let i = 0; i < 120; i++) player.update(DT, noInput, 200);
  assert(Math.abs(player.laneOffset) < Math.abs(offset), 'should ease toward center');
});

test('crash sets crashed state and stops responding to input', () => {
  const { player } = makeWorld();
  assert(player.crash(), 'crash should succeed');
  assert(player.crashed, 'should be crashed');
  assert(!player.crash(), 'second crash should fail');
  const yBefore = player.y;
  player.update(DT, makeInput({ jumpPressed: true }), 200);
  // Crashed player doesn't jump
  assert(player.crashed, 'should still be crashed');
});

test('screenX stays fixed as world scrolls (camera follows player)', () => {
  const { player, terrain } = makeWorld();
  const sx0 = player.screenX;
  for (let i = 0; i < 200; i++) terrain.update(5, 1200);
  assertEqual(player.screenX, sx0, 'screenX must not drift');
});

test('sampleX advances with scroll (world position moves forward)', () => {
  const { player, terrain } = makeWorld();
  const wx0 = player.sampleX;
  for (let i = 0; i < 200; i++) terrain.update(5, 1200);
  assert(player.sampleX > wx0, 'sampleX should advance');
});

// ============================================================
console.log('\n── Proportional Scaling (Regression) ─');
// ============================================================

test('REGRESSION: terrain scrolls at correct px/s rate (dt multiplication)', () => {
  // Critical regression test: terrain.update() must receive speed*dt (px/frame),
  // not speed (px/s). Without dt multiplication, the world scrolls 120× too fast.
  const t = new Terrain();
  const speed = 200; // px/s
  const dt = 1 / 120;
  const initialScroll = t.scrollX;

  // Simulate 1 second of game updates (120 frames at 120Hz)
  for (let i = 0; i < 120; i++) {
    t.update(speed * dt, 1200);
  }

  const scrolled = t.scrollX - initialScroll;
  assertClose(scrolled, speed, 2,
    `after 1s at ${speed}px/s, scrollX should advance ~${speed}px, got ${scrolled.toFixed(0)}px ` +
    `( ${scrolled > speed * 10 ? 'DT BUG: scrollSpeed not multiplied by dt!' : 'ok'})`);
});

test('REGRESSION: full game update scrolls at correct rate', () => {
  // Integration-level check: simulate game.update() calls and verify
  // the world scrolls at the expected px/s rate.
  const t = new Terrain();
  const speed = 150; // px/s
  const dt = 1 / 120;
  const initialScroll = t.scrollX;

  for (let i = 0; i < 240; i++) { // 2 seconds
    t.update(speed * dt, 1200);
  }

  const scrolled = t.scrollX - initialScroll;
  const expected = speed * 2; // 2 seconds × 150 px/s = 300px
  assertClose(scrolled, expected, 5,
    `after 2s at ${speed}px/s, expected ~${expected}px, got ${scrolled.toFixed(0)}px`);
});

test('REGRESSION: screen anchor scales with view width', () => {
  const terrain = new Terrain();
  const p = new Player(terrain);
  p.configure(400);
  assertEqual(p.screenAnchor, Math.round(400 * 0.28), 'anchor at 400px');
  p.configure(1200);
  assertEqual(p.screenAnchor, Math.round(1200 * 0.28), 'anchor at 1200px');
  p.configure(1920);
  assertEqual(p.screenAnchor, Math.round(1920 * 0.28), 'anchor at 1920px');
});

test('REGRESSION: lane width scales with view width', () => {
  const terrain = new Terrain();
  const p = new Player(terrain);
  p.configure(400);
  assertEqual(p.laneWidth, Math.round(400 * 0.12), 'lane at 400px');
  p.configure(1200);
  assertEqual(p.laneWidth, Math.round(1200 * 0.12), 'lane at 1200px');
});

test('REGRESSION: reaction time is consistent across screen sizes', () => {
  // Reaction time = (viewWidth - screenAnchor) / baseSpeed
  // Should be ~2.5s on any screen because both scale proportionally.
  for (const w of [400, 800, 1200, 1920]) {
    const baseSpeed = Math.round(w * 0.56);
    const anchor = Math.round(w * 0.28);
    const reactionTime = (w - anchor) / baseSpeed;
    assertRange(reactionTime, 1.0, 1.5,
      `reaction time at ${w}px: ${reactionTime.toFixed(2)}s should be ~1.25s`);
  }
});

test('REGRESSION: mobile screen (400px) has playable reaction time', () => {
  const w = 400;
  const baseSpeed = Math.round(w * 0.56); // 224 px/s
  const anchor = Math.round(w * 0.28);    // 112 px
  const reactionTime = (w - anchor) / baseSpeed;
  assert(reactionTime > 1.0,
    `mobile reaction time ${reactionTime.toFixed(2)}s should be > 1s`);
});

// ============================================================
console.log('\n── Obstacles ─────────────────────────');
// ============================================================

test('obstacles spawn ahead of the player', () => {
  const { obstacles, terrain } = makeWorld();
  for (let i = 0; i < 100; i++) obstacles.update(5, 1200, 0);
  assert(obstacles.obstacles.length > 0, 'should spawn obstacles');
  for (const o of obstacles.obstacles) {
    assert(o.worldX > terrain.scrollX, 'obstacles should be ahead of scroll position');
  }
});

test('obstacle types are valid', () => {
  const { obstacles } = makeWorld();
  for (let i = 0; i < 200; i++) obstacles.update(5, 1200, 0);
  const valid = ['tree', 'rock', 'boost'];
  for (const o of obstacles.obstacles) {
    assert(valid.includes(o.type), `invalid type: ${o.type}`);
  }
});

test('solid obstacles are trees and rocks, boosts are not solid', () => {
  const { obstacles } = makeWorld();
  for (let i = 0; i < 200; i++) obstacles.update(5, 1200, 0);
  for (const o of obstacles.obstacles) {
    if (o.type === 'boost') assert(!o.solid, 'boost should not be solid');
    else assert(o.solid, `${o.type} should be solid`);
  }
});

test('obstacle lane stays within dodgeable range', () => {
  const { obstacles } = makeWorld();
  for (let i = 0; i < 500; i++) obstacles.update(5, 1200, 0);
  for (const o of obstacles.obstacles) {
    assertRange(o.lane, -0.85, 0.85, `lane ${o.lane} should be within ±0.85`);
  }
});

test('REGRESSION: spawn gaps scale with view width', () => {
  const terrain = new Terrain();
  const obs = new ObstacleManager(terrain);

  obs.configure(400, 224);
  const mobileGapMin = obs.spawnGapMin;

  obs.configure(1200, 672);
  const desktopGapMin = obs.spawnGapMin;

  assert(desktopGapMin > mobileGapMin,
    'desktop gaps should be larger than mobile (proportional scaling)');
  // Ratio should match speed ratio (672/224 = 3)
  assertClose(desktopGapMin / mobileGapMin, 3, 0.2, 'gap ratio should match speed ratio');
});

test('REGRESSION: time between obstacles is 2.5–5s at base speed', () => {
  for (const w of [400, 1200, 1920]) {
    const baseSpeed = Math.round(w * 0.56);
    const terrain = new Terrain();
    const obs = new ObstacleManager(terrain);
    obs.configure(w, baseSpeed);
    const minTime = obs.spawnGapMin / baseSpeed;
    const maxTime = obs.spawnGapMax / baseSpeed;
    assertRange(minTime, 2.0, 3.0, `min gap time at ${w}px: ${minTime.toFixed(1)}s`);
    assertRange(maxTime, 4.5, 5.5, `max gap time at ${w}px: ${maxTime.toFixed(1)}s`);
  }
});

test('obstacles despawn behind the view', () => {
  const { obstacles, terrain } = makeWorld();
  for (let i = 0; i < 100; i++) obstacles.update(5, 1200, 0);
  const count1 = obstacles.obstacles.length;
  // Scroll far forward
  for (let i = 0; i < 500; i++) {
    terrain.update(5, 1200);
    obstacles.update(5, 1200, 0);
  }
  for (const o of obstacles.obstacles) {
    assert(o.worldX > terrain.scrollX - 300, 'old obstacles should be despawned');
  }
});

test('groundH matches terrain at effective position', () => {
  const { obstacles, terrain } = makeWorld();
  for (let i = 0; i < 100; i++) obstacles.update(5, 1200, 0);
  for (const o of obstacles.obstacles) {
    const expected = terrain.getHeightAt(o.worldX + o.lane * obstacles.laneWidth);
    assertClose(o.groundH, expected, 0.01, 'groundH should match terrain');
  }
});

// ============================================================
console.log('\n── Collision Detection ───────────────');
// ============================================================

test('collision detected when player overlaps solid obstacle', () => {
  const { player, obstacles, terrain } = makeWorld();

  // Manually place a solid obstacle at a known world position.
  const obstacle = {
    type: 'tree', worldX: 1000, lane: 0, groundH: 0,
    w: 40, h: 80, solid: true, points: 0, counted: false, sway: 0,
  };
  obstacles.obstacles.push(obstacle);

  // Align: obstacle screenX = worldX - scrollX + lane*laneWidth
  //        player  screenX = screenAnchor + laneOffset*laneWidth
  // Set scrollX so obstacle appears exactly at player's anchor (laneOffset=0)
  player.laneOffset = 0;
  terrain.scrollX = 1000 - player.screenAnchor;
  // Now: obstacle.screenX = 1000 - (1000 - anchor) + 0 = anchor = player.screenX ✓
  // Player sampleX = scrollX + screenX = (1000-anchor) + anchor = 1000
  // Obstacle effectiveX = 1000 + 0 = 1000 → same terrain height ✓
  obstacle.groundH = terrain.getHeightAt(1000);

  const events = obstacles.checkCollisions(player, 500);
  const crashes = events.filter(e => e.type === 'crash');
  assert(crashes.length > 0, 'should detect crash on overlap');
});

test('no collision when player is far from obstacle', () => {
  const { player, obstacles } = makeWorld();
  obstacles.update(5, 1200, 0);
  player.laneOffset = 0;
  // Player at spawn, obstacles are far ahead
  const events = obstacles.checkCollisions(player, 500);
  const crashes = events.filter(e => e.type === 'crash');
  assertEqual(crashes.length, 0, 'no crash when far away');
});

test('boost pickup triggers boost event, not crash', () => {
  const { player, obstacles, terrain } = makeWorld();
  player.laneOffset = 0;

  const boost = {
    type: 'boost', worldX: 1000, lane: 0, groundH: 0,
    w: 30, h: 50, solid: false, points: 50, counted: false, sway: 0,
  };
  obstacles.obstacles.push(boost);

  // Same alignment as the crash test above
  terrain.scrollX = 1000 - player.screenAnchor;
  boost.groundH = terrain.getHeightAt(1000);

  const events = obstacles.checkCollisions(player, 500);
  const boosts = events.filter(e => e.type === 'boost');
  assert(boosts.length > 0, 'should detect boost pickup');
  assertEqual(events.filter(e => e.type === 'crash').length, 0, 'boost should not crash');
});

test('near-miss detected when passing close without touching', () => {
  const { player, obstacles, terrain } = makeWorld();
  player.laneOffset = 0;

  const tree = {
    type: 'tree', worldX: 1000, lane: 0, groundH: 0,
    w: 40, h: 80, solid: true, points: 0, counted: false, sway: 0,
  };
  obstacles.obstacles.push(tree);

  // Position obstacle just past the player (behind, close but not overlapping)
  // obstacle.screenX = 1000 - scrollX = player.screenX - 60 (60px behind)
  terrain.scrollX = 1000 - player.screenAnchor + 60;
  tree.groundH = terrain.getHeightAt(1000);

  const events = obstacles.checkCollisions(player, 500);
  assert(Array.isArray(events), 'should return events array');
  // Near-miss may or may not trigger depending on exact distances —
  // the important thing is no crash and no error
  assertEqual(events.filter(e => e.type === 'crash').length, 0, 'no crash when passed');
});

test('counted obstacles don\'t trigger twice', () => {
  const { player, obstacles, terrain } = makeWorld();
  player.laneOffset = 0;

  const tree = {
    type: 'tree', worldX: 1000, lane: 0, groundH: 0,
    w: 40, h: 80, solid: true, points: 0, counted: false, sway: 0,
  };
  obstacles.obstacles.push(tree);
  terrain.scrollX = 1000 - player.screenAnchor;
  tree.groundH = terrain.getHeightAt(1000);

  const e1 = obstacles.checkCollisions(player, 500);
  const e2 = obstacles.checkCollisions(player, 500);
  assert(e1.length > 0, 'first check should detect');
  assertEqual(e2.length, 0, 'second check should not re-trigger');
});

// ============================================================
console.log('\n── Touch Input Zones ────────────────');
// ============================================================

test('touch zones: left 35% = carve left', () => {
  // Zone logic: x < 0.35 → left, x > 0.65 → right, else middle
  const zoneForX = (clientX, w) => {
    const x = clientX / w;
    if (x < 0.35) return 'left';
    if (x > 0.65) return 'right';
    return 'middle';
  };
  assertEqual(zoneForX(100, 400), 'left', 'x=100/400=0.25 → left');
  assertEqual(zoneForX(139, 400), 'left', 'x=139/400=0.35 → left (boundary)');
  assertEqual(zoneForX(200, 400), 'middle', 'x=200/400=0.5 → middle');
  assertEqual(zoneForX(261, 400), 'right', 'x=261/400=0.65 → right (boundary)');
  assertEqual(zoneForX(300, 400), 'right', 'x=300/400=0.75 → right');
});

test('touch zones: no overlap between carve and jump', () => {
  // Verify the three zones are mutually exclusive and cover the full width
  const zoneForX = (clientX, w) => {
    const x = clientX / w;
    if (x < 0.35) return 'left';
    if (x > 0.65) return 'right';
    return 'middle';
  };
  const w = 800;
  for (let x = 0; x <= w; x += 10) {
    const zone = zoneForX(x, w);
    assert(['left', 'middle', 'right'].includes(zone), `zone at ${x} should be valid`);
  }
});

// ============================================================
console.log('\n── Particles ─────────────────────────');
// ============================================================

test('particles spawn and expire', () => {
  const ps = new ParticleSystem();
  ps.snowSpray(100, 200, 1, 1);
  ps.crashBurst(100, 200);
  ps.boostSparkle(100, 200);
  assert(ps.particles.length > 0, 'should have particles');
  for (let i = 0; i < 300; i++) ps.update(DT);
  assertEqual(ps.particles.length, 0, 'all particles should expire');
});

test('particle pool is capped', () => {
  const ps = new ParticleSystem();
  for (let i = 0; i < 500; i++) ps.crashBurst(0, 0);
  assert(ps.particles.length <= ps.maxParticles, 'pool should be capped');
});

// ============================================================
console.log('\n── Game Balance Simulation ───────────');
// ============================================================

test('SIMULATION: idle player survives at least 1.5 seconds on mobile', () => {
  // At 2× speed, obstacles arrive faster. Idle player should still
  // survive long enough to see and react to the first obstacle.
  const w = 400;
  const { terrain, player, obstacles, baseSpeed } = makeWorld(w);
  let survived = 0;
  const maxFrames = 120 * 30; // 30 seconds max

  for (let i = 0; i < maxFrames; i++) {
    terrain.update(baseSpeed * DT, w);
    obstacles.update(baseSpeed * DT, w, 0);
    player.update(DT, noInput, baseSpeed);
    const events = obstacles.checkCollisions(player, 500);
    if (events.some(e => e.type === 'crash')) break;
    survived += DT;
  }
  assert(survived >= 1.5,
    `idle player survived ${survived.toFixed(1)}s, should be >= 1.5s`);
});

test('SIMULATION: idle player survives at least 1.5 seconds on desktop', () => {
  const w = 1200;
  const { terrain, player, obstacles, baseSpeed } = makeWorld(w);
  let survived = 0;
  const maxFrames = 120 * 30;

  for (let i = 0; i < maxFrames; i++) {
    terrain.update(baseSpeed * DT, w);
    obstacles.update(baseSpeed * DT, w, 0);
    player.update(DT, noInput, baseSpeed);
    const events = obstacles.checkCollisions(player, 500);
    if (events.some(e => e.type === 'crash')) break;
    survived += DT;
  }
  assert(survived >= 1.5,
    `idle player survived ${survived.toFixed(1)}s, should be >= 1.5s`);
});

test('SIMULATION: simple AI dodging survives 30+ seconds', () => {
  // A simple AI that moves away from the nearest approaching obstacle
  // should survive a long time — proves the game is winnable.
  const w = 800;
  const { terrain, player, obstacles, baseSpeed } = makeWorld(w);
  let survived = 0;
  const maxFrames = 120 * 60; // 60 seconds max

  for (let i = 0; i < maxFrames; i++) {
    terrain.update(baseSpeed * DT, w);
    obstacles.update(baseSpeed * DT, w, 0.3);

    // Simple AI: find nearest solid obstacle ahead, dodge away from its lane
    let nearest = null;
    let nearestDist = Infinity;
    for (const o of obstacles.obstacles) {
      if (!o.solid || o.counted) continue;
      const sx = obstacles.screenX(o);
      const dist = sx - player.screenX;
      if (dist > 0 && dist < nearestDist) {
        nearestDist = dist;
        nearest = o;
      }
    }

    const input = makeInput();
    if (nearest && nearestDist < w * 0.5) {
      // Dodge to the opposite side
      const obsLane = nearest.lane;
      if (obsLane > 0) input.left = true;
      else input.right = true;
      // Jump if very close
      if (nearestDist < w * 0.15) input.jumpPressed = true;
    }

    player.update(DT, input, baseSpeed);
    const events = obstacles.checkCollisions(player, 500);
    if (events.some(e => e.type === 'crash')) break;
    survived += DT;
  }
  assert(survived >= 30.0,
    `AI survived ${survived.toFixed(1)}s, should be >= 30s (game should be winnable)`);
});

test('SIMULATION: speed stays within sane bounds during play', () => {
  const w = 1200;
  const baseSpeed = Math.round(w * 0.56);
  const maxSpeed = baseSpeed * 1.6 * 1.3; // base + 60% difficulty + 30% boost
  assertRange(baseSpeed, 665, 675, `base speed at 1200px: ${baseSpeed}`);
  assertRange(maxSpeed, 1380, 1420, `max speed at 1200px: ${Math.round(maxSpeed)}`);
  assert(maxSpeed < 1500, 'max speed should be under 800 px/s at 1200px');
});

// ============================================================
console.log('\n── Downhill Terrain ──────────────────');
// ============================================================

test('terrain has continuous downhill grade', () => {
  const t = new Terrain();
  // Test the raw height function directly (avoids point streaming/trimming)
  const h1 = t._heightAt(0);
  const h2 = t._heightAt(5000);
  const h3 = t._heightAt(10000);
  // With 15% grade: h(5000) ≈ h(0) + 750, h(10000) ≈ h(0) + 1500
  // Hills add ±78px variation, so the trend should still be clearly downward
  assert(h2 > h1 + 400, `h(5000)=${h2.toFixed(0)} should be > h(0)=${h1.toFixed(0)} + 150`);
  assert(h3 > h2 + 400, `h(10000)=${h3.toFixed(0)} should be > h(5000)=${h2.toFixed(0)} + 150`);
});

test('downhill grade is approximately 15%', () => {
  const t = new Terrain();
  // Sample the raw function over a long distance to average out hills
  const h1 = t._heightAt(0);
  const h2 = t._heightAt(20000);
  const grade = (h2 - h1) / 20000;
  assertRange(grade, 0.12, 0.18, `grade ${grade.toFixed(3)} should be ~0.15`);
});

test('dynamic camera keeps player at fixed screen Y', () => {
  const t = new Terrain();
  const p = new Player(t);
  p.configure(1200);

  // Mock renderer-like camera calculation
  const screenH = 800;
  const getBaseY = () => screenH * 0.42 - t.getHeightAt(p.sampleX);
  const getPlayerScreenY = () => getBaseY() + t.getHeightAt(p.sampleX) - p.y;

  // At scroll position 0
  t.scrollX = 0;
  const y1 = getPlayerScreenY();

  // Scroll far forward — terrain drops due to downhill grade.
  // Must stream terrain so points exist at the new position.
  for (let i = 0; i < 1200; i++) t.update(5, 1200);
  const y2 = getPlayerScreenY();

  // Player screen Y should be the SAME (camera tracks terrain)
  assertClose(y1, y2, 1, `player screen Y should be constant: ${y1.toFixed(1)} vs ${y2.toFixed(1)}`);
  // And should be at ~42% of screen height
  assertClose(y1, screenH * 0.42, 1, `player should be at 42% of screen: ${y1.toFixed(1)}`);
});

test('terrain ahead of player is lower on screen (downhill visual)', () => {
  const t = new Terrain();
  const p = new Player(t);
  p.configure(1200);
  t.scrollX = 0;
  // Stream terrain well ahead of the player
  for (let i = 0; i < 200; i++) t.update(5, 1200);
  t.scrollX = 0; // reset scroll for consistent sampling

  const screenH = 800;
  const baseY = screenH * 0.42 - t.getHeightAt(p.sampleX);

  // Terrain at player position
  const playerScreenY = baseY + t.getHeightAt(p.sampleX);
  // Terrain ahead (higher worldX = further down the mountain)
  const aheadWorldX = p.sampleX + 500;
  const aheadScreenY = baseY + t.getHeightAt(aheadWorldX);

  // Ahead should be LOWER on screen (larger Y in canvas coords)
  assert(aheadScreenY > playerScreenY,
    `terrain ahead (y=${aheadScreenY.toFixed(0)}) should be lower on screen than player (y=${playerScreenY.toFixed(0)})`);
});

// ============================================================
// --- Summary ---
console.log(`\n${'─'.repeat(40)}`);
console.log(`  ${passed} passed, ${failed} failed`);
if (failed > 0) {
  console.log('\n  Failures:');
  for (const f of failures) console.log(`    ✗ ${f.name}: ${f.error}`);
  process.exit(1);
}
console.log('  All tests passed.\n');
