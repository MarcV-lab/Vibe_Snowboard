'use strict';

/**
 * main.js — entry point. Creates the Game and runs the fixed-timestep loop.
 */
(function () {
  const canvas = document.getElementById('game');
  const game = new Game(canvas);

  let lastTime = performance.now();
  let accumulator = 0;
  const FIXED_DT = 1 / 120; // 120 Hz physics

  function frame(now) {
    const elapsed = Math.min((now - lastTime) / 1000, 0.1); // clamp after tab switch
    lastTime = now;
    accumulator += elapsed;

    while (accumulator >= FIXED_DT) {
      game.update(FIXED_DT);
      accumulator -= FIXED_DT;
    }

    game.render(elapsed);
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
})();
