'use strict';

/**
 * Terrain — procedurally generated endless snowy slope.
 * Heightmap built from layered sine waves + smoothed noise.
 * World scrolls left; terrain streams in ahead and is discarded behind.
 */
class Terrain {
  constructor() {
    this.reset();
  }

  reset() {
    this.points = [];       // { x, y } world-space heightmap samples
    this.sampleDist = 20;   // horizontal distance between samples
    this.baseY = 0;         // baseline height (screen-space anchor set by renderer)
    this.scrollX = 0;       // how far the world has scrolled
    this._seedOffsets = [
      Math.random() * 1000,
      Math.random() * 1000,
      Math.random() * 1000,
    ];
    this._generateUpTo(2400);
  }

  /** Raw terrain height function (world coords). Continuous downhill grade
   *  with rolling hills — the mountain never ends, the camera tracks the
   *  player vertically so they stay at a fixed screen position while the
   *  slope drops away beneath them. */
  _heightAt(worldX) {
    const s = this._seedOffsets;
    let h = 0;
    // Rolling hills — reduced amplitude so the downhill grade dominates
    h += Math.sin(worldX * 0.0016 + s[0]) * 50;
    h += Math.sin(worldX * 0.0043 + s[1]) * 20;
    h += Math.sin(worldX * 0.011 + s[2]) * 8;
    // Continuous downhill: terrain drops as worldX increases (going forward).
    // Positive h = lower on screen (canvas Y grows downward).
    // 6% grade — noticeable but not extreme.
    h += worldX * 0.06;
    return h;
  }

  _generateUpTo(worldX) {
    if (this.points.length === 0) {
      let x = -400;
      while (x <= worldX) {
        this.points.push({ x, y: this._heightAt(x) });
        x += this.sampleDist;
      }
      return;
    }
    const lastX = this.points[this.points.length - 1].x;
    let x = lastX + this.sampleDist;
    while (x <= worldX) {
      this.points.push({ x, y: this._heightAt(x) });
      x += this.sampleDist;
    }
  }

  /** Advance the world. viewWidth is the screen width in pixels. */
  update(scrollSpeed, viewWidth) {
    this.scrollX += scrollSpeed;
    this._generateUpTo(this.scrollX + viewWidth + 2000);
    // Trim points far behind the view
    const cutoff = this.scrollX - 800;
    while (this.points.length > 2 && this.points[0].x < cutoff) {
      this.points.shift();
    }
  }

  /** Terrain height at a world x, interpolated between samples. */
  getHeightAt(worldX) {
    const pts = this.points;
    if (pts.length === 0) return 0;
    if (worldX <= pts[0].x) return pts[0].y;
    if (worldX >= pts[pts.length - 1].x) return pts[pts.length - 1].y;

    const idx = Math.floor((worldX - pts[0].x) / this.sampleDist);
    const a = pts[Math.min(idx, pts.length - 1)];
    const b = pts[Math.min(idx + 1, pts.length - 1)];
    if (!a || !b || a === b) return a ? a.y : 0;
    const t = (worldX - a.x) / (b.x - a.x);
    return a.y + (b.y - a.y) * t;
  }

  /** Terrain slope (dy/dx) at a world x — used for board angle. */
  getSlopeAt(worldX) {
    const d = 10;
    const h1 = this.getHeightAt(worldX - d);
    const h2 = this.getHeightAt(worldX + d);
    return (h2 - h1) / (2 * d);
  }

  /** Visible points in screen space for rendering. */
  getVisiblePoints(screenAnchorX, screenBaseY, viewWidth) {
    const result = [];
    for (const p of this.points) {
      const sx = p.x - this.scrollX;
      if (sx < -100 || sx > viewWidth + 200) continue;
      result.push({ x: sx, y: screenBaseY + p.y });
    }
    return result;
  }
}
