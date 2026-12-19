'use strict';

/**
 * ObstacleManager — spawns, tracks, and collision-checks trees, rocks, boosts.
 * Obstacles live in world space and scroll with the terrain.
 */
class ObstacleManager {
  constructor(terrain) {
    this.terrain = terrain;
    this.reset();
  }

  reset() {
    this.obstacles = [];
    this.nextSpawnX = 1200;
    this.spawnGapMin = 350;
    this.spawnGapMax = 700;
  }

  update(scrollSpeed, viewWidth, difficulty) {
    // Spawn ahead
    const horizon = this.terrain.scrollX + viewWidth + 1800;
    while (this.nextSpawnX < horizon) {
      this._spawn(this.nextSpawnX, difficulty);
      const gap = this.spawnGapMin + Math.random() * (this.spawnGapMax - this.spawnGapMin);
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
    else type = 'tree'; // extra trees at higher difficulty

    // Lane offset: where on the slope width it sits (-1..1)
    const lane = (Math.random() * 2 - 1) * 0.85;
    // Sample terrain at the effective world position (including lane offset)
    // so the obstacle sits correctly on the slope at its screen position.
    const effectiveX = worldX + lane * 120;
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
      sway: Math.random() * Math.PI * 2, // for tree sway animation
    });
  }

  /** Screen x of an obstacle given the camera scroll. */
  screenX(o) {
    return o.worldX - this.terrain.scrollX + o.lane * 120;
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
        // Near-miss detection: passed close without touching
        const dx = Math.abs((pb.x + pb.w / 2) - (ob.x + ob.w / 2));
        const passed = (pb.x > ob.x + ob.w) || (pb.x + pb.w < ob.x);
        if (passed && dx < 90 && !o.counted) {
          o.counted = true;
          events.push({ type: 'nearmiss', obstacle: o });
        }
      }
    }
    return events;
  }
}
