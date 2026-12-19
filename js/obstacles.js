'use strict';

/**
 * ObstacleManager — spawns, tracks, and collision-checks trees, rocks, boosts.
 * All distances scale with view width so difficulty is consistent
 * across phone, tablet, and desktop screens.
 */
class ObstacleManager {
  constructor(terrain) {
    this.terrain = terrain;
    this.laneWidth = 120;     // set by configure()
    this.spawnGapMin = 500;   // set by configure()
    this.spawnGapMax = 1000;  // set by configure()
    this.firstSpawnX = 1500;  // set by configure()
    this.reset();
  }

  /**
   * Scale spawn distances to the view width.
   * Gaps are sized so obstacles arrive every 2.5–5s at base speed.
   */
  configure(viewWidth, baseSpeed) {
    this.laneWidth = Math.round(viewWidth * 0.12);
    // Time between obstacles = gap / speed. Target 2.5–5s at base speed.
    this.spawnGapMin = Math.round(baseSpeed * 2.5);
    this.spawnGapMax = Math.round(baseSpeed * 5.0);
    // First obstacle spawns well off-screen right
    this.firstSpawnX = Math.round(viewWidth * 1.5);
  }

  reset() {
    this.obstacles = [];
    this.nextSpawnX = this.firstSpawnX;
  }

  update(scrollSpeed, viewWidth, difficulty) {
    // Spawn ahead
    const horizon = this.terrain.scrollX + viewWidth + this.spawnGapMax * 2;
    while (this.nextSpawnX < horizon) {
      this._spawn(this.nextSpawnX, difficulty);
      const gap = this.spawnGapMin + Math.random() * (this.spawnGapMax - this.spawnGapMin);
      // Difficulty tightens gaps by at most 30%
      this.nextSpawnX += gap / (1 + difficulty * 0.3);
    }

    // Despawn behind
    const cutoff = this.terrain.scrollX - 300;
    this.obstacles = this.obstacles.filter(o => o.worldX > cutoff);
  }

  _spawn(worldX, difficulty) {
    const roll = Math.random();
    let type;
    if (roll < 0.40) type = 'tree';
    else if (roll < 0.70) type = 'rock';
    else if (roll < 0.85) type = 'boost';
    else type = 'tree';

    // Lane offset: keep obstacles within reach of the player (-0.8..0.8)
    // so every obstacle is dodgeable.
    const lane = (Math.random() * 2 - 1) * 0.8;
    const effectiveX = worldX + lane * this.laneWidth;
    const groundH = this.terrain.getHeightAt(effectiveX);

    const defs = {
      tree:  { w: 40, h: 80,  solid: true,  points: 0 },
      rock:  { w: 36, h: 28,  solid: true,  points: 0 },
      boost: { w: 30, h: 50,  solid: false, points: 50 },
    };
    const def = defs[type];

    this.obstacles.push({
      type,
      worldX,
      lane,
      groundH,
      w: def.w,
      h: def.h,
      solid: def.solid,
      points: def.points,
      counted: false,
      sway: Math.random() * Math.PI * 2,
    });
  }

  /** Screen x of an obstacle given the camera scroll. */
  screenX(o) {
    return o.worldX - this.terrain.scrollX + o.lane * this.laneWidth;
  }

  /**
   * Check collisions against the player.
   * Returns array of events: { type: 'crash'|'boost'|'nearmiss', obstacle }
   */
  checkCollisions(player, screenBaseY) {
    const events = [];
    const pb = player.getBounds(screenBaseY);

    for (const o of this.obstacles) {
      const ox = this.screenX(o);
      const oy = screenBaseY + o.groundH - o.h;

      const ob = { x: ox - o.w / 2, y: oy, w: o.w, h: o.h };

      const overlap = pb.x < ob.x + ob.w &&
                      pb.x + pb.w > ob.x &&
                      pb.y < ob.y + ob.h &&
                      pb.y + pb.h > ob.y;

      if (overlap) {
        if (o.solid && !o.counted) {
          o.counted = true;
          events.push({ type: 'crash', obstacle: o });
        } else if (!o.solid && !o.counted) {
          o.counted = true;
          events.push({ type: 'boost', obstacle: o });
        }
      } else if (!o.counted && o.solid) {
        // Near-miss: passed close without touching
        const dx = Math.abs((pb.x + pb.w / 2) - (ob.x + ob.w / 2));
        const passed = (pb.x > ob.x + ob.w) || (pb.x + pb.w < ob.x);
        if (passed && dx < this.laneWidth * 0.6 && !o.counted) {
          o.counted = true;
          events.push({ type: 'nearmiss', obstacle: o });
        }
      }
    }
    return events;
  }
}
