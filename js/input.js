'use strict';

/**
 * Input — keyboard and touch state tracking.
 * Exposes carve direction, jump (edge-triggered), and mute toggle.
 */
class Input {
  constructor(canvas) {
    this.left = false;
    this.right = false;
    this.jumpPressed = false;   // edge-triggered, consumed each frame
    this.mutePressed = false;   // edge-triggered
    this.anyInput = false;      // for menu start

    this._touchStartX = 0;
    this._touchStartY = 0;
    this._touchActive = false;

    window.addEventListener('keydown', (e) => this._onKeyDown(e));
    window.addEventListener('keyup', (e) => this._onKeyUp(e));

    canvas.addEventListener('touchstart', (e) => this._onTouchStart(e), { passive: false });
    canvas.addEventListener('touchmove', (e) => this._onTouchMove(e), { passive: false });
    canvas.addEventListener('touchend', (e) => this._onTouchEnd(e), { passive: false });

    canvas.addEventListener('mousedown', (e) => this._onMouseDown(e));
    canvas.addEventListener('mouseup', (e) => this._onMouseUp(e));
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

  _onTouchStart(e) {
    e.preventDefault();
    this.anyInput = true;
    const t = e.changedTouches[0];
    this._touchStartX = t.clientX;
    this._touchStartY = t.clientY;
    this._touchActive = true;
    this.jumpPressed = true;
  }

  _onTouchMove(e) {
    e.preventDefault();
    if (!this._touchActive) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - this._touchStartX;
    const threshold = 30;
    this.left = dx < -threshold;
    this.right = dx > threshold;
  }

  _onTouchEnd(e) {
    e.preventDefault();
    this._touchActive = false;
    this.left = false;
    this.right = false;
  }

  _onMouseDown(e) {
    this.anyInput = true;
    if (e.button === 0) this.jumpPressed = true;
    if (e.button === 2) this.right = true;
  }

  _onMouseUp(e) {
    if (e.button === 2) this.right = false;
  }

  /** Call at end of each frame to clear edge-triggered flags. */
  postUpdate() {
    this.jumpPressed = false;
    this.mutePressed = false;
    this.anyInput = false;
  }
}
