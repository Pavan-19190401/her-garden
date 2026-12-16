import './style.css';
import { HerGardenScene } from './gardenScene.js';

function boot() {
  const canvas = document.getElementById('garden-canvas');
  const ui = {
    introOverlay: document.getElementById('intro-overlay'),
    timeHud: document.getElementById('time-hud'),
    timeText: document.getElementById('time-text'),
    timeIcon: document.getElementById('time-icon'),
    loopVeil: document.getElementById('loop-veil'),
  };

  // Start rendering immediately with zero blocking on external web fonts
  const scene = new HerGardenScene(canvas, ui);

  // Refresh firefly calligraphy targets once "Great Vibes" web font finishes loading
  if (document.fonts && document.fonts.load) {
    Promise.all([
      document.fonts.load('400 220px "Great Vibes"'),
      document.fonts.ready,
    ])
      .then(() => {
        scene.refreshFireflyTextTargets();
      })
      .catch(() => {});
  }

  // Allow optional ?t=<seconds>&freeze=1 query params for deterministic inspection
  const params = new URLSearchParams(window.location.search);
  const startT = parseFloat(params.get('t'));
  const freeze = params.get('freeze') === '1';
  if (!Number.isNaN(startT) && startT >= 0) {
    scene.elapsed = startT;
  }

  let last = performance.now();
  function frame(now) {
    const rawDt = (now - last) / 1000;
    last = now;
    const dt = freeze ? 0 : Math.min(rawDt, 0.05);

    scene.update(dt);
    scene.render();
    requestAnimationFrame(frame);
  }

  scene.update(0);
  scene.render();
  requestAnimationFrame(frame);

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space') {
      e.preventDefault();
      scene.togglePause();
    } else if (e.code === 'KeyR') {
      scene.restart();
    }
  });
}

boot();
