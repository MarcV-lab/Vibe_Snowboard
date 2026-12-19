'use strict';

/**
 * Player — the snowboarder. Physics for carving, jumping, crashing.
 * All horizontal distances scale with view width for consistent feel
 * across phone, tablet, and desktop screens.
 */
class Player {
  constructor(terrain) {
    this.terrain = terrain;
    this.screenAnchor = 350; // set by configure()
    this.laneWidth = 120;    // set by configure()
    this.carveSpeed = 5.0;   // laneOffset units per second (full range in 0.4s)
    this.jumpVelocity = 700;  // increased for tree clearance at high speed
    this.gravity = 1600;      // matched to jump velocity for snappy arc
    this.reset();
  }

  /**
   * Scale horizontal layout to the view width.
   * anchor at 28% from left, lane span at 12% of width each side.
   */
  configure(viewWidth) {
    this.screenAnchor = Math.round(viewWidth * 0.28);
    this.laneWidth = Math.round(viewWidth * 0.12);
  }

  reset() {
    this.y = 0;                 // height above terrain (0 = on ground)
    this.vy = 0;                // vertical velocity (jump)
    this.laneOffset = 0;        // horizontal carve offset from anchor (-1..1)
    this.tilt = 0;              // board tilt angle for rendering
    this.grounded = true;
    this.crashed = false;
    this.crashTimer = 0;
    this.width = 36;
    this.height = 50;
    this.airTime = 0;
    this.maxAirTime = 0;
    this.carveIntensity = 0;
    this.speedBoost = 0;        // temporary speed multiplier from boosts
    this.invincible = false;
    this.rotation = 0;          // trick rotation while airborne
  }

  /** Screen X — the camera follows the player. */
  get screenX() {
    return this.screenAnchor + this.laneOffset * this.laneWidth;
  }

  /** World X for terrain sampling — advances as the world scrolls. */
  get sampleX() {
    return this.terrain.scrollX + this.screenX;
  }

  update(dt, input, speed) {
    if (this.crashed) {
      this.crashTimer += dt;
      this.rotation += dt * 8;
      this.vy -= 1800 * dt;
      this.y += this.vy * dt;
      if (this.y < 0) {
        this.y = 0;
        this.vy = 0;
      }
      return;
    }

    // --- Carving (horizontal movement) ---
    const carveDir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    this.laneOffset += carveDir * this.carveSpeed * dt;
    this.laneOffset = Math.max(-1, Math.min(1, this.laneOffset));
    // Ease back toward center when no input — gentle, not instant
    if (carveDir === 0) {
      this.laneOffset *= Math.pow(0.7, dt * 2);
    }
    this.carveIntensity = Math.abs(carveDir);
    const targetTilt = carveDir * 0.35 + this.terrain.getSlopeAt(this.sampleX) * 0.5;
    this.tilt += (targetTilt - this.tilt) * Math.min(1, dt * 10);

    // --- Jumping ---
    if (input.jumpPressed && this.grounded) {
      this.vy = this.jumpVelocity;
      this.grounded = false;
      this.airTime = 0;
      return 'jump';
    }

    if (!this.grounded) {
      this.vy -= this.gravity * dt;
      this.y += this.vy * dt;
      this.airTime += dt;
      this.maxAirTime = Math.max(this.maxAirTime, this.airTime);
      if (carveDir !== 0) this.rotation += carveDir * dt * 6;

      // Landing check
      if (this.y <= 0) {
        this.y = 0;
        this.grounded = true;
        const impact = -this.vy;
        this.vy = 0;
        const air = this.airTime;
        this.airTime = 0;
        this.rotation = 0;
        return { land: true, impact, airTime: air };
      }
    }

    // Speed boost decay
    if (this.speedBoost > 0) {
      this.speedBoost = Math.max(0, this.speedBoost - dt * 0.5);
    }

    return null;
  }

  crash() {
    if (this.invincible || this.crashed) return false;
    this.crashed = true;
    this.crashTimer = 0;
    this.vy = 200;
    return true;
  }

  applyBoost(duration) {
    this.speedBoost = Math.min(1.5, this.speedBoost + duration);
  }

  /** Bounding box in screen space for collision checks. */
  getBounds(screenBaseY) {
    const groundY = screenBaseY + this.terrain.getHeightAt(this.sampleX);
    const px = this.screenX;
    const py = groundY - this.y - this.height;
    const w = this.width;
    const h = this.height;
    // Shrink box for forgiving collisions
    return { x: px - w * 0.35, y: py + h * 0.15, w: w * 0.7, h: h * 0.7 };
  }
}
