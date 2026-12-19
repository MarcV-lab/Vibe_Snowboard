'use strict';

/**
 * Game — orchestrates all systems: state machine, scoring, combos,
 * collisions, difficulty progression, high-score persistence.
 *
 * All speed and distance values scale with view width so the game
 * feels identical on a phone (400px) and a desktop (1920px).
 */
class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.input = new Input(canvas);
    this.audio = new AudioManager();
    this.terrain = new Terrain();
    this.player = new Player(this.terrain);
    this.obstacles = new ObstacleManager(this.terrain);
    this.particles = new ParticleSystem();
    this.renderer = new Renderer(canvas);

    this.state = 'menu'; // menu | playing | crashed | gameover
    this.score = 0;
    this.displayScore = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.baseSpeed = 200;   // set by _configureForWidth()
    this.speed = 200;
    this.distance = 0;
    this.difficulty = 0;
    this.highScore = this._loadHighScore();
    this.stateTimer = 0;

    this._configureForWidth();
    this._bindUI();
    this._updateHighScoreUI();

    // Reconfigure on resize / orientation change
    window.addEventListener('resize', () => this._configureForWidth());
  }

  /**
   * Scale all speed and layout values to the current view width.
   * baseSpeed = 28% of screen width per second.
   * Obstacle at right edge takes ~2.5s to reach the player at 28% anchor.
   */
  _configureForWidth() {
    const w = this.renderer.width;
    this.baseSpeed = Math.round(w * 0.28);
    this.player.configure(w);
    this.obstacles.configure(w, this.baseSpeed);
    // If a game is in progress, keep current speed within new bounds
    if (this.state === 'playing') {
      this.speed = Math.min(this.speed, this.baseSpeed * 2);
    } else {
      this.speed = this.baseSpeed;
    }
  }

  _bindUI() {
    document.getElementById('start-btn').addEventListener('click', () => this.start());
    document.getElementById('restart-btn').addEventListener('click', () => this.start());
  }

  _loadHighScore() {
    try {
      return parseInt(localStorage.getItem('snowboard_highscore') || '0', 10) || 0;
    } catch (e) {
      return 0;
    }
  }

  _saveHighScore() {
    try {
      localStorage.setItem('snowboard_highscore', String(this.highScore));
    } catch (e) { /* private mode */ }
  }

  _updateHighScoreUI() {
    document.getElementById('high-score-value').textContent = this.highScore.toLocaleString();
    document.getElementById('high-score').classList.remove('hidden');
  }

  start() {
    this.audio.init();
    this.audio.resume();

    this.terrain.reset();
    this.player.reset();
    this.obstacles.reset();
    this.particles.reset();

    this.state = 'playing';
    this.score = 0;
    this.displayScore = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.speed = this.baseSpeed;
    this.distance = 0;
    this.difficulty = 0;
    this.stateTimer = 0;

    document.getElementById('menu').classList.add('hidden');
    document.getElementById('game-over').classList.add('hidden');
    document.getElementById('hud').classList.remove('hidden');

    // Show touch zone guide on touch devices, fade after 4s
    if ('ontouchstart' in window || navigator.maxTouchPoints > 0) {
      const zones = document.getElementById('touch-zones');
      zones.classList.remove('hidden', 'fade-out');
      setTimeout(() => zones.classList.add('fade-out'), 4000);
      setTimeout(() => zones.classList.add('hidden'), 5000);
    }
  }

  _gameOver() {
    this.state = 'gameover';
    const isRecord = this.score > this.highScore;
    if (isRecord) {
      this.highScore = Math.floor(this.score);
      this._saveHighScore();
      this._updateHighScoreUI();
    }

    document.getElementById('final-score').textContent = Math.floor(this.score).toLocaleString();
    document.getElementById('final-best').textContent = this.highScore.toLocaleString();
    document.getElementById('new-record').classList.toggle('hidden', !isRecord);
    document.getElementById('game-over').classList.remove('hidden');
    document.getElementById('hud').classList.add('hidden');
  }

  _addScore(points, popupX, popupY, label, color) {
    const multiplied = Math.floor(points * (1 + this.combo * 0.25));
    this.score += multiplied;
    if (popupX !== undefined) {
      this.particles.scorePopup(popupX, popupY, label || `+${multiplied}`, color);
    }
  }

  _bumpCombo() {
    this.combo++;
    this.comboTimer = 3.5;
    this.audio.combo(this.combo);
    const el = document.getElementById('combo');
    el.textContent = this.combo > 1 ? `${this.combo}x COMBO!` : '';
    el.classList.add('pop');
    setTimeout(() => el.classList.remove('pop'), 120);
  }

  update(dt) {
    // Update dynamic camera BEFORE using baseY for collisions/particles
    this.renderer.updateCamera(this);

    if (this.input.mutePressed) {
      this.audio.toggleMute();
    }

    if (this.state === 'menu') {
      this.terrain.update(this.baseSpeed * 0.3 * dt, this.renderer.width);
      this.input.postUpdate();
      return;
    }

    if (this.state === 'gameover') {
      this.particles.update(dt);
      this.terrain.update(this.speed * 0.2 * dt, this.renderer.width);
      this.input.postUpdate();
      return;
    }

    if (this.state === 'crashed') {
      this.stateTimer += dt;
      this.player.update(dt, this.input, 0);
      this.particles.update(dt);
      this.terrain.update(this.speed * 0.3 * dt, this.renderer.width);
      this.audio.setCarving(false, 0);
      this.audio.setWindIntensity(0);
      if (this.stateTimer > 1.8) {
        this._gameOver();
      }
      this.input.postUpdate();
      return;
    }

    // --- Playing state ---

    // Difficulty ramps with distance — speed increases by at most 60%
    // over the entire run, never the old +175%.
    this.difficulty = Math.min(1, this.distance / (this.baseSpeed * 80));
    const targetSpeed = this.baseSpeed * (1 + this.difficulty * 0.6)
      + this.player.speedBoost * this.baseSpeed * 0.3;
    this.speed += (targetSpeed - this.speed) * Math.min(1, dt * 2);

    this.distance += this.speed * dt;
    this.score += this.speed * dt * 0.08 * (1 + this.combo * 0.1);

    // Combo decay
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.combo = 0;
        document.getElementById('combo').textContent = '';
      }
    }

    // World scroll — speed is px/s, dt converts to px/frame
    this.terrain.update(this.speed * dt, this.renderer.width);
    this.obstacles.update(this.speed * dt, this.renderer.width, this.difficulty);

    // Player physics
    const playerEvent = this.player.update(dt, this.input, this.speed);
    if (playerEvent === 'jump') {
      this.audio.jump();
      const gy = this.renderer.baseY + this.terrain.getHeightAt(this.player.sampleX);
      this.particles.snowSpray(this.player.screenX, gy, 0, 1.5);
    } else if (playerEvent && playerEvent.land) {
      this.audio.land();
      const gy = this.renderer.baseY + this.terrain.getHeightAt(this.player.sampleX);
      this.particles.snowSpray(this.player.screenX, gy, 0, Math.min(2, playerEvent.impact / 300));
      if (playerEvent.airTime > 0.6) {
        const pts = Math.floor(playerEvent.airTime * 80);
        this._addScore(pts, this.player.screenX, gy - 80, `AIR +${pts}`, 'rgba(120,220,255,1)');
        this._bumpCombo();
      }
    }

    // Carve particles + audio
    const p = this.player;
    if (p.grounded && p.carveIntensity > 0) {
      const gy = this.renderer.baseY + this.terrain.getHeightAt(p.sampleX);
      const dir = this.input.right ? 1 : -1;
      this.particles.snowSpray(p.screenX - dir * 15, gy, dir, p.carveIntensity);
    }
    this.audio.setCarving(p.grounded && p.carveIntensity > 0, p.carveIntensity);
    this.audio.setWindIntensity(Math.min(1, this.speed / (this.baseSpeed * 2)));

    // Air trail
    if (!p.grounded && !p.crashed) {
      const gy = this.renderer.baseY + this.terrain.getHeightAt(p.sampleX) - p.y;
      this.particles.airTrail(p.screenX, gy - 20);
    }

    // Collisions
    const events = this.obstacles.checkCollisions(p, this.renderer.baseY);
    for (const ev of events) {
      const ox = this.obstacles.screenX(ev.obstacle);
      const oy = this.renderer.baseY + ev.obstacle.groundH - ev.obstacle.h / 2;

      if (ev.type === 'crash') {
        if (p.crash()) {
          this.audio.crash();
          this.audio.setCarving(false, 0);
          this.particles.crashBurst(ox, oy);
          this.state = 'crashed';
          this.stateTimer = 0;
          this.combo = 0;
          document.getElementById('combo').textContent = '';
        }
      } else if (ev.type === 'boost') {
        this.audio.boost();
        p.applyBoost(0.8);
        this._addScore(ev.obstacle.points, ox, oy - 30, `BOOST +${ev.obstacle.points}`, 'rgba(255,213,74,1)');
        this.particles.boostSparkle(ox, oy);
        this._bumpCombo();
      } else if (ev.type === 'nearmiss') {
        this._addScore(15, ox, oy - 40, 'CLOSE!', 'rgba(160,255,160,1)');
        this._bumpCombo();
      }
    }

    this.particles.update(dt);

    // HUD update
    this.displayScore += (this.score - this.displayScore) * Math.min(1, dt * 8);
    document.getElementById('score').textContent = Math.floor(this.displayScore).toLocaleString();
    document.getElementById('speed').textContent = `${Math.round(this.speed / (this.baseSpeed / 30))} km/h`;

    this.input.postUpdate();
  }

  render(dt) {
    this.renderer.render(this, dt);
  }
}
