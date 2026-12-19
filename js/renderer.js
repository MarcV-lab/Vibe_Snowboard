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
    this._drawForeground(ctx, game);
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
    const t = this.time;

    // --- Ground shadow (drawn before transform, stays on terrain) ---
    if (!p.crashed) {
      const shadowScale = Math.max(0.3, 1 - p.y / 200);
      ctx.fillStyle = `rgba(60,100,160,${0.3 * shadowScale})`;
      ctx.beginPath();
      ctx.ellipse(x, groundY + 3, 24 * shadowScale, 6 * shadowScale, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    ctx.translate(x, y);

    if (p.crashed) {
      ctx.rotate(p.rotation);
      ctx.globalAlpha = Math.max(0, 1 - p.crashTimer * 0.5);
    } else {
      ctx.rotate(p.tilt + (p.grounded ? 0 : p.rotation * 0.5));
    }

    const crouch = p.grounded ? 0 : 10;          // tuck knees when airborne
    const lean = p.tilt * 30;                     // weight shift when carving
    const speedRatio = Math.min(1, game.speed / (game.baseSpeed * 1.5));
    const scarfWave = Math.sin(t * 8) * 4 * speedRatio;
    const boosting = p.speedBoost > 0;

    // ============ SCARF (flows behind, drawn first = behind body) ============
    ctx.strokeStyle = boosting ? '#ffd54a' : '#e84a5f';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(lean * 0.3 - 2, -58 + crouch);
    ctx.quadraticCurveTo(
      -20 - speedRatio * 15, -54 + crouch + scarfWave,
      -35 - speedRatio * 25, -48 + crouch + scarfWave * 2
    );
    ctx.stroke();
    // Scarf tail
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(lean * 0.3 - 2, -56 + crouch);
    ctx.quadraticCurveTo(
      -15 - speedRatio * 10, -48 + crouch - scarfWave,
      -28 - speedRatio * 20, -40 + crouch - scarfWave
    );
    ctx.stroke();

    // ============ SNOWBOARD ============
    // Board base with gradient
    const boardGrad = ctx.createLinearGradient(0, -8, 0, 2);
    if (boosting) {
      boardGrad.addColorStop(0, '#ffe082');
      boardGrad.addColorStop(1, '#ffb300');
    } else {
      boardGrad.addColorStop(0, '#ff6b6b');
      boardGrad.addColorStop(1, '#c0392b');
    }
    ctx.fillStyle = boardGrad;
    ctx.beginPath();
    if (ctx.roundRect) {
      ctx.roundRect(-26, -8, 52, 9, 4);
    } else {
      ctx.rect(-26, -8, 52, 9);
    }
    ctx.fill();
    // Board top stripe
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.fillRect(-22, -6, 44, 2);
    // Board tip/tail highlights
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.beginPath();
    ctx.ellipse(-24, -4, 3, 4, 0, 0, Math.PI * 2);
    ctx.ellipse(24, -4, 3, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    // Bindings
    ctx.fillStyle = '#2c3e50';
    ctx.fillRect(-12, -10, 8, 5);
    ctx.fillRect(6, -10, 8, 5);

    // ============ LEGS (bent knee stance) ============
    // Back leg
    ctx.strokeStyle = '#1a2a4a';
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-10, -8);           // boot on board
    ctx.lineTo(-8 + lean * 0.2, -24 + crouch);  // knee
    ctx.lineTo(-2 + lean * 0.4, -36 + crouch);  // hip
    ctx.stroke();
    // Front leg
    ctx.strokeStyle = '#2a3a5a';
    ctx.beginPath();
    ctx.moveTo(10, -8);
    ctx.lineTo(8 + lean * 0.2, -24 + crouch);
    ctx.lineTo(2 + lean * 0.4, -36 + crouch);
    ctx.stroke();
    // Boots
    ctx.fillStyle = '#111';
    ctx.beginPath();
    ctx.ellipse(-10, -7, 7, 4, 0, 0, Math.PI * 2);
    ctx.ellipse(10, -7, 7, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    // ============ TORSO (jacket with volume) ============
    const hipX = lean * 0.4;
    const hipY = -36 + crouch;
    const shoulderX = lean * 0.8;
    const shoulderY = -58 + crouch;

    // Jacket body — filled shape, not a stick
    const jacketGrad = ctx.createLinearGradient(0, shoulderY, 0, hipY);
    jacketGrad.addColorStop(0, boosting ? '#ffca28' : '#4a90d9');
    jacketGrad.addColorStop(1, boosting ? '#ff8f00' : '#2a5a9a');
    ctx.fillStyle = jacketGrad;
    ctx.beginPath();
    ctx.moveTo(hipX - 8, hipY);
    ctx.quadraticCurveTo(hipX - 10, hipY - 12, shoulderX - 9, shoulderY);
    ctx.lineTo(shoulderX + 9, shoulderY);
    ctx.quadraticCurveTo(hipX + 10, hipY - 12, hipX + 8, hipY);
    ctx.closePath();
    ctx.fill();
    // Jacket zipper
    ctx.strokeStyle = 'rgba(255,255,255,0.3)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(hipX, hipY - 2);
    ctx.lineTo(shoulderX, shoulderY + 2);
    ctx.stroke();
    // Collar
    ctx.fillStyle = boosting ? '#ff8f00' : '#1a3a6a';
    ctx.beginPath();
    ctx.ellipse(shoulderX, shoulderY + 1, 9, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    // ============ ARMS (dynamic pose) ============
    const armSwing = p.grounded ? p.carveIntensity * 12 : 18;
    const armRaise = p.grounded ? 0 : -8;

    // Back arm
    ctx.strokeStyle = boosting ? '#ff8f00' : '#2a5a9a';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(shoulderX - 6, shoulderY + 4);
    ctx.quadraticCurveTo(
      shoulderX - 14 - armSwing, shoulderY + 8 + armRaise,
      shoulderX - 18 - armSwing, shoulderY + 16 + armRaise
    );
    ctx.stroke();
    // Back glove
    ctx.fillStyle = '#222';
    ctx.beginPath();
    ctx.arc(shoulderX - 18 - armSwing, shoulderY + 16 + armRaise, 4, 0, Math.PI * 2);
    ctx.fill();

    // Front arm
    ctx.strokeStyle = boosting ? '#ffca28' : '#4a90d9';
    ctx.beginPath();
    ctx.moveTo(shoulderX + 6, shoulderY + 4);
    ctx.quadraticCurveTo(
      shoulderX + 14 + armSwing, shoulderY + 6 + armRaise,
      shoulderX + 20 + armSwing, shoulderY + 12 + armRaise
    );
    ctx.stroke();
    // Front glove
    ctx.fillStyle = '#333';
    ctx.beginPath();
    ctx.arc(shoulderX + 20 + armSwing, shoulderY + 12 + armRaise, 4, 0, Math.PI * 2);
    ctx.fill();

    // ============ HEAD (helmet + goggles + face) ============
    const headX = shoulderX + lean * 0.2;
    const headY = shoulderY - 12;

    // Neck
    ctx.strokeStyle = '#e8b88a';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(shoulderX, shoulderY);
    ctx.lineTo(headX, headY + 6);
    ctx.stroke();

    // Face (skin)
    ctx.fillStyle = '#f0c8a0';
    ctx.beginPath();
    ctx.arc(headX, headY, 9, 0, Math.PI * 2);
    ctx.fill();

    // Helmet — covers top and back of head
    const helmetGrad = ctx.createLinearGradient(headX, headY - 10, headX, headY + 4);
    helmetGrad.addColorStop(0, boosting ? '#ffca28' : '#e74c3c');
    helmetGrad.addColorStop(1, boosting ? '#ff8f00' : '#c0392b');
    ctx.fillStyle = helmetGrad;
    ctx.beginPath();
    ctx.arc(headX, headY - 1, 10, Math.PI * 0.95, Math.PI * 2.05);
    ctx.lineTo(headX + 8, headY + 4);
    ctx.quadraticCurveTo(headX, headY + 1, headX - 10, headY + 2);
    ctx.closePath();
    ctx.fill();
    // Helmet vent detail
    ctx.strokeStyle = 'rgba(0,0,0,0.2)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(headX - 4, headY - 8);
    ctx.lineTo(headX + 2, headY - 9);
    ctx.stroke();

    // Goggles — strap + lens with shine
    ctx.strokeStyle = '#1a1a2e';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(headX - 10, headY - 2);
    ctx.lineTo(headX - 12, headY - 1);
    ctx.stroke();
    // Goggle lens
    const lensGrad = ctx.createLinearGradient(headX - 6, headY - 4, headX + 6, headY + 2);
    lensGrad.addColorStop(0, '#4af0ff');
    lensGrad.addColorStop(0.5, '#1a8aaa');
    lensGrad.addColorStop(1, '#0a4a5a');
    ctx.fillStyle = lensGrad;
    ctx.beginPath();
    if (ctx.roundRect) {
      ctx.roundRect(headX - 7, headY - 4, 15, 7, 3);
    } else {
      ctx.rect(headX - 7, headY - 4, 15, 7);
    }
    ctx.fill();
    // Goggle shine
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.beginPath();
    ctx.ellipse(headX - 3, headY - 2, 3, 1.5, -0.3, 0, Math.PI * 2);
    ctx.fill();
    // Goggle frame
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    if (ctx.roundRect) {
      ctx.roundRect(headX - 7, headY - 4, 15, 7, 3);
    } else {
      ctx.rect(headX - 7, headY - 4, 15, 7);
    }
    ctx.stroke();

    // Mouth (determined expression)
    ctx.strokeStyle = '#a06040';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(headX + 2, headY + 5, 3, 0.1, Math.PI - 0.1);
    ctx.stroke();

    ctx.restore();
    ctx.globalAlpha = 1;
  }

  /**
   * Foreground parallax — dark tree silhouettes at the bottom edge,
   * scrolling FASTER than the terrain (closer to camera = faster).
   * Sparse and low so they frame the action without blocking it.
   */
  _drawForeground(ctx, game) {
    const W = this.width;
    const H = this.height;
    const scroll = game.terrain.scrollX * 1.6; // faster = closer to camera
    const baseScroll = game.terrain.scrollX;

    // Generate deterministic foreground trees based on world position
    // Only draw a few at a time — sparse framing, not obstruction
    const spacing = 700; // pixels between foreground trees (world space)
    const firstTree = Math.floor((baseScroll - 200) / spacing) * spacing;

    for (let wx = firstTree; wx < baseScroll + W + 400; wx += spacing) {
      const sx = wx - scroll;
      if (sx < -100 || sx > W + 100) continue;

      // Deterministic variation per tree
      const seed = Math.sin(wx * 0.01) * 0.5 + 0.5;
      const treeH = 80 + seed * 60;
      const treeW = 30 + seed * 20;
      const bottomY = H + 10; // anchored below screen bottom

      // Dark silhouette — almost black with a blue tint
      ctx.fillStyle = 'rgba(8, 15, 30, 0.85)';

      // Trunk
      ctx.fillRect(sx - 3, bottomY - treeH * 0.3, 6, treeH * 0.3);

      // Pine tree layers (triangles)
      const layers = 4;
      for (let i = 0; i < layers; i++) {
        const ly = bottomY - treeH * 0.2 - i * (treeH * 0.2);
        const lw = treeW * (1 - i * 0.2);
        ctx.beginPath();
        ctx.moveTo(sx, ly - treeH * 0.25);
        ctx.lineTo(sx - lw / 2, ly);
        ctx.lineTo(sx + lw / 2, ly);
        ctx.closePath();
        ctx.fill();
      }

      // Subtle snow rim light on the left edge (moonlight)
      ctx.strokeStyle = 'rgba(120, 160, 220, 0.15)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(sx - 1, bottomY - treeH * 0.9);
      ctx.lineTo(sx - treeW * 0.4, bottomY - treeH * 0.2);
      ctx.stroke();
    }
  }

  _drawVignette(ctx, W, H) {
    const grad = ctx.createRadialGradient(W / 2, H / 2, H * 0.4, W / 2, H / 2, H * 0.9);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(0,10,30,0.35)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
  }
}
