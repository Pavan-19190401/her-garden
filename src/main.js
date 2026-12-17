import './style.css';
import { HerGardenScene } from './gardenScene.js';

function setupAudio() {
  const audio = document.getElementById('bgm-audio');
  const toggleBtn = document.getElementById('sound-toggle');
  if (!audio || !toggleBtn) return;

  const TARGET_VOL = 0.85;
  let fadeRaf = null;
  let unlocked = false;

  function fadeVolumeTo(target, durationMs = 900) {
    if (fadeRaf) cancelAnimationFrame(fadeRaf);
    const startVol = audio.volume;
    const startTime = performance.now();
    function step(now) {
      const p = Math.min(1, (now - startTime) / durationMs);
      audio.volume = startVol + (target - startVol) * p;
      if (p < 1) {
        fadeRaf = requestAnimationFrame(step);
      } else {
        fadeRaf = null;
      }
    }
    fadeRaf = requestAnimationFrame(step);
  }

  function updateButtonState() {
    const isPlaying = !audio.paused && !audio.muted;
    toggleBtn.classList.toggle('is-muted', !isPlaying);
    if (unlocked || isPlaying) {
      toggleBtn.classList.remove('is-prompt');
    }
  }

  async function startPlayback() {
    try {
      audio.muted = false;
      if (audio.paused) {
        audio.volume = 0.02;
        await audio.play();
        fadeVolumeTo(TARGET_VOL, 1100);
      } else {
        fadeVolumeTo(TARGET_VOL, 400);
      }
      unlocked = true;
      updateButtonState();
      return true;
    } catch {
      updateButtonState();
      return false;
    }
  }

  // Attempt immediate autoplay; if blocked by browser policy, unlock on first user interaction
  startPlayback().then((ok) => {
    if (!ok) {
      toggleBtn.classList.add('is-prompt');
      toggleBtn.classList.add('is-muted');
      const onFirstGesture = () => {
        startPlayback().then((played) => {
          if (played) {
            window.removeEventListener('pointerdown', onFirstGesture);
            window.removeEventListener('keydown', onFirstGesture);
          }
        });
      };
      window.addEventListener('pointerdown', onFirstGesture, { passive: true });
      window.addEventListener('keydown', onFirstGesture, { passive: true });
    }
  });

  toggleBtn.addEventListener('click', async (e) => {
    e.stopPropagation();
    if (audio.paused || audio.muted) {
      await startPlayback();
    } else {
      audio.muted = true;
      unlocked = true;
      updateButtonState();
    }
  });
}

function boot() {
  const canvas = document.getElementById('garden-canvas');
  const ui = {
    introOverlay: document.getElementById('intro-overlay'),
    timeHud: document.getElementById('time-hud'),
    timeText: document.getElementById('time-text'),
    timeIcon: document.getElementById('time-icon'),
    loopVeil: document.getElementById('loop-veil'),
  };

  const scene = new HerGardenScene(canvas, ui);
  setupAudio();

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
