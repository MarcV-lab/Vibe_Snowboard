'use strict';

/**
 * Renderer — all canvas drawing: sky, parallax mountains, terrain,
 * obstacles, player, particles.
 */
class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = 0;
    this.height = 0;
    this.baseY = 0;       // screen y where terrain baseline sits
    this.time = 0;
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.canvas.width = this.width * dpr;
    this.canvas.height = this.height * dpr;
    this.canvas.style.width = this.width + 'px';
    this.canvas.style.height = this.height + 'px';
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /**
   * Dynamic camera: track the player's terrain height so they stay at a
   * fixed vertical screen position (~42% from top) while the downhill
   * slope drops away beneath them. Also computes a camera altitude
   * offset for parallax background descent.
   */
  updateCamera(game) {
    const playerH = game.terrain.getHeightAt(game.player.sampleX);
    this.baseY = this.height * 0.42 - playerH;
    // Camera altitude for parallax: as the player descends, background
    // mountains shift up slightly to reinforce the feeling of dropping.
    this.cameraAltitude = playerH;
  }

  render(game, dt) {
    this.time += dt;
    this.updateCamera(game);
    const ctx = this.ctx;
    const W = this.width;
    const H = this.height;

    this._drawSky(ctx, W, H, game);
    this._drawParallaxMountains(ctx, W, H, game);
    this._drawTerrain(ctx, W, H, game);
    this._drawObstacles(ctx, game);
    this._drawPlayer(ctx, game);
    game.particles.render(ctx);
    this._drawVignette(ctx, W, H);
  }

  _drawSky(ctx, W, H, game) {
    const t = this.time * 0.02;
    const hue = 210 + Math.sin(t) * 20;
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, `hsl(${hue}, 60%, 18%)`);
    grad.addColorStop(0.5, `hsl(${hue + 10}, 55%, 35%)`);
    grad.addColorStop(0.85, `hsl(${hue + 20}, 50%, 55%)`);
    grad.addColorStop(1, `hsl(${hue + 30}, 45%, 65%)`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Sun / moon glow
    const sunX = W * 0.75;
    const sunY = H * 0.18;
    const sunGrad = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, 120);
    sunGrad.addColorStop(0, 'rgba(255,240,200,0.5)');
    sunGrad.addColorStop(1, 'rgba(255,240,200,0)');
    ctx.fillStyle = sunGrad;
    ctx.fillRect(sunX - 120, sunY - 120, 240, 240);

    // Stars (fade in at "night" phase)
    const starAlpha = Math.max(0, Math.sin(t * 0.7)) * 0.6;
    if (starAlpha > 0.05) {
      ctx.fillStyle = `rgba(255,255,255,${starAlpha})`;
      for (let i = 0; i < 60; i++) {
        const sx = ((i * 137.5) % W);
        const sy = ((i * 89.3) % (H * 0.4));
        const tw = 0.5 + 0.5 * Math.sin(this.time * 3 + i);
        ctx.globalAlpha = starAlpha * tw;
        ctx.fillRect(sx, sy, 2, 2);
      }
      ctx.globalAlpha = 1;
    }
  }

  _drawParallaxMountains(ctx, W, H, game) {
    const scroll = game.terrain.scrollX;
    // Vertical parallax: as camera descends (cameraAltitude grows), background
    // mountains shift up at a fraction of the rate — reinforces downhill feel.
    const alt = (this.cameraAltitude || 0) * 0.15;
    const layers = [
      { factor: 0.15, color: 'rgba(40,60,100,0.7)',  base: 0.50, amp: 80, step: 200 },
      { factor: 0.30, color: 'rgba(55,80,130,0.55)', base: 0.58, amp: 60, step: 150 },
      { factor: 0.50, color: 'rgba(70,100,160,0.4)',  base: 0.66, amp: 40, step: 100 },
    ];

    for (const layer of layers) {
      ctx.fillStyle = layer.color;
      ctx.beginPath();
      ctx.moveTo(0, H);
      const offset = scroll * layer.factor;
      for (let x = 0; x <= W + layer.step; x += layer.step) {
        const wx = x + offset;
        const y = H * layer.base - alt * layer.factor
          + Math.sin(wx * 0.005) * layer.amp
          + Math.sin(wx * 0.013) * layer.amp * 0.4;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(W, H);
      ctx.closePath();
      ctx.fill();
    }
  }

  _drawTerrain(ctx, W, H, game) {
    const terrain = game.terrain;
    const pts = terrain.getVisiblePoints(0, this.baseY, W);
    if (pts.length < 2) return;

    // Snow body
    ctx.beginPath();
    ctx.moveTo(pts[0].x, H);
    for (const p of pts) ctx.lineTo(p.x, p.y);
    ctx.lineTo(pts[pts.length - 1].x, H);
    ctx.closePath();

    const grad = ctx.createLinearGradient(0, this.baseY - 100, 0, H);
    grad.addColorStop(0, '#f0f6ff');
    grad.addColorStop(0.3, '#d8e8f8');
    grad.addColorStop(1, '#a8c8e8');
    ctx.fillStyle = grad;
    ctx.fill();

    // Snow surface highlight line
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (const p of pts) ctx.lineTo(p.x, p.y);
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Subtle track marks behind the player
    const px = game.player.screenX;
    ctx.beginPath();
    ctx.moveTo(0, this.baseY + terrain.getHeightAt(terrain.scrollX));
    for (let x = 0; x <= px; x += 20) {
      const wx = terrain.scrollX + x;
      ctx.lineTo(x, this.baseY + terrain.getHeightAt(wx) + 2);
    }
    ctx.strokeStyle = 'rgba(150,180,220,0.25)';
    ctx.lineWidth = 4;
    ctx.stroke();
  }

  _drawObstacles(ctx, game) {
    const mgr = game.obstacles;
    const baseY = this.baseY;

    for (const o of mgr.obstacles) {
      const x = mgr.screenX(o);
      if (x < -80 || x > this.width + 80) continue;
      const y = baseY + o.groundH;

      if (o.type === 'tree') this._drawTree(ctx, x, y, o);
      else if (o.type === 'rock') this._drawRock(ctx, x, y, o);
      else if (o.type === 'boost') this._drawBoost(ctx, x, y, o);
    }
  }

  _drawTree(ctx, x, groundY, o) {
    const sway = Math.sin(this.time * 2 + o.sway) * 3;
    // Trunk
    ctx.fillStyle = '#5a3a1e';
    ctx.fillRect(x - 4, groundY - 20, 8, 20);
    // Pine layers
    const layers = 3;
    for (let i = 0; i < layers; i++) {
      const ly = groundY - 20 - i * 22;
      const lw = 36 - i * 8;
      ctx.fillStyle = i % 2 === 0 ? '#1e5a2e' : '#2a7a3e';
      ctx.beginPath();
      ctx.moveTo(x + sway * (i + 1) * 0.3, ly - 30);
      ctx.lineTo(x - lw / 2, ly);
      ctx.lineTo(x + lw / 2, ly);
      ctx.closePath();
      ctx.fill();
      // Snow cap
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      ctx.moveTo(x + sway * (i + 1) * 0.3, ly - 30);
      ctx.lineTo(x - lw * 0.25, ly - 12);
      ctx.lineTo(x + lw * 0.25, ly - 12);
      ctx.closePath();
      ctx.fill();
    }
  }

  _drawRock(ctx, x, groundY, o) {
    ctx.fillStyle = '#6a7a8a';
    ctx.beginPath();
    ctx.moveTo(x - o.w / 2, groundY);
    ctx.lineTo(x - o.w * 0.3, groundY - o.h);
    ctx.lineTo(x + o.w * 0.2, groundY - o.h * 0.8);
    ctx.lineTo(x + o.w / 2, groundY);
    ctx.closePath();
    ctx.fill();
    // Snow cap
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.moveTo(x - o.w * 0.3, groundY - o.h);
    ctx.lineTo(x + o.w * 0.2, groundY - o.h * 0.8);
    ctx.lineTo(x + o.w * 0.1, groundY - o.h * 0.55);
    ctx.lineTo(x - o.w * 0.15, groundY - o.h * 0.65);
    ctx.closePath();
    ctx.fill();
  }

  _drawBoost(ctx, x, groundY, o) {
    const bob = Math.sin(this.time * 4 + o.sway) * 6;
    const y = groundY - o.h / 2 + bob;
    // Glowing arrow/chevron pointing downhill
    ctx.save();
    ctx.translate(x, y);
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 30);
    glow.addColorStop(0, 'rgba(255,213,74,0.5)');
    glow.addColorStop(1, 'rgba(255,213,74,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(-30, -30, 60, 60);

    ctx.fillStyle = '#ffd54a';
    ctx.beginPath();
    ctx.moveTo(0, 18);
    ctx.lineTo(-14, -2);
    ctx.lineTo(-5, -2);
    ctx.lineTo(-5, -18);
    ctx.lineTo(5, -18);
    ctx.lineTo(5, -2);
    ctx.lineTo(14, -2);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#fff8e0';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  _drawPlayer(ctx, game) {
    const p = game.player;
    const baseY = this.baseY;
    const groundY = baseY + game.terrain.getHeightAt(p.sampleX);
    const x = p.screenX;
    const y = groundY - p.y;

    ctx.save();
    ctx.translate(x, y);

    if (p.crashed) {
      ctx.rotate(p.rotation);
      ctx.globalAlpha = Math.max(0, 1 - p.crashTimer * 0.5);
    } else {
      ctx.rotate(p.tilt + (p.grounded ? 0 : p.rotation));
    }

    // Shadow on ground
    if (!p.crashed) {
      ctx.save();
      ctx.rotate(-(p.tilt + (p.grounded ? 0 : p.rotation)));
      ctx.fillStyle = 'rgba(80,120,180,0.25)';
      ctx.beginPath();
      ctx.ellipse(0, p.y + 4, 22, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Snowboard
    ctx.fillStyle = p.speedBoost > 0 ? '#ffd54a' : '#e8403a';
    ctx.beginPath();
    if (ctx.roundRect) {
      ctx.roundRect(-22, -6, 44, 8, 4);
    } else {
      ctx.rect(-22, -6, 44, 8);
    }
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillRect(-18, -4, 36, 2);

    // Body — simple stylized snowboarder
    const crouch = p.grounded ? 0 : 6;
    // Legs
    ctx.strokeStyle = '#2a3a5a';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-8, -6);
    ctx.lineTo(-4, -22 + crouch);
    ctx.moveTo(8, -6);
    ctx.lineTo(4, -22 + crouch);
    ctx.stroke();
    // Torso
    ctx.strokeStyle = '#3a7abd';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(0, -22 + crouch);
    ctx.lineTo(p.tilt * -20, -42 + crouch);
    ctx.stroke();
    // Arms
    ctx.strokeStyle = '#3a7abd';
    ctx.lineWidth = 5;
    const armSwing = p.grounded ? p.carveIntensity * 10 : 14;
    ctx.beginPath();
    ctx.moveTo(p.tilt * -10, -34 + crouch);
    ctx.lineTo(-16 - armSwing, -28 + crouch);
    ctx.moveTo(p.tilt * -10, -34 + crouch);
    ctx.lineTo(16 + armSwing, -30 + crouch);
    ctx.stroke();
    // Head
    ctx.fillStyle = '#f0c8a0';
    ctx.beginPath();
    ctx.arc(p.tilt * -24, -50 + crouch, 8, 0, Math.PI * 2);
    ctx.fill();
    // Helmet
    ctx.fillStyle = '#e8403a';
    ctx.beginPath();
    ctx.arc(p.tilt * -24, -52 + crouch, 8, Math.PI, 0);
    ctx.fill();
    // Goggles
    ctx.fillStyle = '#1a1a2e';
    ctx.fillRect(p.tilt * -24 - 6, -52 + crouch, 12, 4);

    ctx.restore();
    ctx.globalAlpha = 1;
  }

  _drawVignette(ctx, W, H) {
    const grad = ctx.createRadialGradient(W / 2, H / 2, H * 0.4, W / 2, H / 2, H * 0.9);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(0,10,30,0.35)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
  }
}
