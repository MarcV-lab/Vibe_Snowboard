'use strict';

/**
 * ParticleSystem — pooled particle effects: snow spray, crash debris,
 * boost sparkles, score popups.
 */
class ParticleSystem {
  constructor() {
    this.particles = [];
    this.maxParticles = 300;
  }

  reset() {
    this.particles.length = 0;
  }

  _add(p) {
    if (this.particles.length >= this.maxParticles) {
      this.particles.shift();
    }
    this.particles.push(p);
  }

  /** Snow spray from carving. */
  snowSpray(x, y, dir, intensity) {
    const count = Math.ceil(intensity * 3);
    for (let i = 0; i < count; i++) {
      this._add({
        type: 'snow',
        x: x + (Math.random() - 0.5) * 20,
        y: y + (Math.random() - 0.5) * 6,
        vx: -dir * (40 + Math.random() * 120) - 80,
        vy: -(30 + Math.random() * 90),
        life: 0.4 + Math.random() * 0.3,
        maxLife: 0.7,
        size: 2 + Math.random() * 4,
        color: 'rgba(255,255,255,0.9)',
        gravity: 200,
      });
    }
  }

  /** Burst of debris on crash. */
  crashBurst(x, y) {
    for (let i = 0; i < 30; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 100 + Math.random() * 300;
      this._add({
        type: 'debris',
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 100,
        life: 0.6 + Math.random() * 0.5,
        maxLife: 1.1,
        size: 3 + Math.random() * 5,
        color: Math.random() > 0.5 ? 'rgba(255,255,255,0.95)' : 'rgba(180,210,240,0.9)',
        gravity: 500,
      });
    }
  }

  /** Sparkles for boost pickup. */
  boostSparkle(x, y) {
    for (let i = 0; i < 20; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 50 + Math.random() * 150;
      this._add({
        type: 'sparkle',
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0.5 + Math.random() * 0.4,
        maxLife: 0.9,
        size: 2 + Math.random() * 3,
        color: Math.random() > 0.5 ? 'rgba(255,213,74,1)' : 'rgba(120,220,255,1)',
        gravity: 0,
      });
    }
  }

  /** Floating score text popup. */
  scorePopup(x, y, text, color) {
    this._add({
      type: 'text',
      x, y,
      vx: 0,
      vy: -60,
      life: 0.9,
      maxLife: 0.9,
      size: 20,
      text,
      color: color || 'rgba(255,213,74,1)',
      gravity: 0,
    });
  }

  /** Trail particles while airborne. */
  airTrail(x, y) {
    this._add({
      type: 'snow',
      x: x + (Math.random() - 0.5) * 10,
      y: y + (Math.random() - 0.5) * 10,
      vx: -30 - Math.random() * 40,
      vy: 10 + Math.random() * 20,
      life: 0.3,
      maxLife: 0.3,
      size: 1.5 + Math.random() * 2,
      color: 'rgba(200,225,255,0.7)',
      gravity: 0,
    });
  }

  update(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += (p.gravity || 0) * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
  }

  render(ctx) {
    for (const p of this.particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      if (p.type === 'text') {
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.font = `800 ${p.size}px 'Segoe UI', system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(p.text, p.x, p.y);
        ctx.globalAlpha = 1;
      } else {
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * alpha, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
  }
}
