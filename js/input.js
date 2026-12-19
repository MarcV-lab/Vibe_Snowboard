'use strict';

/**
 * Input — keyboard and touch state tracking.
 *
 * Touch controls (zone-based, no tap/carve conflict):
 *   · Hold LEFT 35% of screen  → carve left
 *   · Hold RIGHT 35% of screen → carve right
 *   · Tap MIDDLE 30%           → jump
 *
 * Keyboard:
 *   · ← → / A D  → carve
 *   · ↑ / W / Space → jump
 *   · M → mute
 */
class Input {
  constructor(canvas) {
    this.left = false;
    this.right = false;
    this.jumpPressed = false;   // edge-triggered, consumed each frame
    this.mutePressed = false;   // edge-triggered
    this.anyInput = false;

    // Track active touches by identifier for multi-touch support
    this._touches = new Map(); // touchId → { zone: 'left'|'right'|'middle', startTime }

    window.addEventListener('keydown', (e) => this._onKeyDown(e));
    window.addEventListener('keyup', (e) => this._onKeyUp(e));

    canvas.addEventListener('touchstart', (e) => this._onTouchStart(e), { passive: false });
    canvas.addEventListener('touchmove', (e) => this._onTouchMove(e), { passive: false });
    canvas.addEventListener('touchend', (e) => this._onTouchEnd(e), { passive: false });
    canvas.addEventListener('touchcancel', (e) => this._onTouchEnd(e), { passive: false });

    // Mouse: left button = jump, right button = carve right (desktop testing)
    canvas.addEventListener('mousedown', (e) => this._onMouseDown(e));
    canvas.addEventListener('mouseup', (e) => this._onMouseUp(e));
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  _onKeyDown(e) {
    this.anyInput = true;
    switch (e.code) {
      case 'ArrowLeft':
      case 'KeyA':
        this.left = true;
        e.preventDefault();
        break;
      case 'ArrowRight':
      case 'KeyD':
        this.right = true;
        e.preventDefault();
        break;
      case 'ArrowUp':
      case 'KeyW':
      case 'Space':
        if (!e.repeat) this.jumpPressed = true;
        e.preventDefault();
        break;
      case 'KeyM':
        if (!e.repeat) this.mutePressed = true;
        break;
    }
  }

  _onKeyUp(e) {
    switch (e.code) {
      case 'ArrowLeft':
      case 'KeyA':
        this.left = false;
        break;
      case 'ArrowRight':
      case 'KeyD':
        this.right = false;
        break;
    }
  }

  /** Determine which zone a touch falls in based on screen width. */
  _zoneForX(clientX) {
    const w = window.innerWidth;
    const x = clientX / w;
    if (x < 0.35) return 'left';
    if (x > 0.65) return 'right';
    return 'middle';
  }

  _onTouchStart(e) {
    e.preventDefault();
    this.anyInput = true;
    for (const t of e.changedTouches) {
      const zone = this._zoneForX(t.clientX);
      this._touches.set(t.identifier, { zone, startTime: performance.now() });
      if (zone === 'middle') {
        this.jumpPressed = true;
      }
    }
    this._updateTouchState();
  }

  _onTouchMove(e) {
    e.preventDefault();
    // Allow sliding between zones: update zone if finger moves to a different area
    for (const t of e.changedTouches) {
      const existing = this._touches.get(t.identifier);
      if (existing) {
        existing.zone = this._zoneForX(t.clientX);
      }
    }
    this._updateTouchState();
  }

  _onTouchEnd(e) {
    e.preventDefault();
    for (const t of e.changedTouches) {
      this._touches.delete(t.identifier);
    }
    this._updateTouchState();
  }

  /** Recompute left/right from all active touches. */
  _updateTouchState() {
    this.left = false;
    this.right = false;
    for (const { zone } of this._touches.values()) {
      if (zone === 'left') this.left = true;
      if (zone === 'right') this.right = true;
    }
  }

  _onMouseDown(e) {
    this.anyInput = true;
    if (e.button === 0) {
      // Left click: zone-based like touch
      const zone = this._zoneForX(e.clientX);
      if (zone === 'left') this.left = true;
      else if (zone === 'right') this.right = true;
      else this.jumpPressed = true;
    }
    if (e.button === 2) this.right = true;
  }

  _onMouseUp(e) {
    if (e.button === 0) { this.left = false; this.right = false; }
    if (e.button === 2) this.right = false;
  }

  /** Call at end of each frame to clear edge-triggered flags. */
  postUpdate() {
    this.jumpPressed = false;
    this.mutePressed = false;
    this.anyInput = false;
  }
}
