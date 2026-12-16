/**
 * Generates normalized target coordinates in sky space for:
 *  - Parametric heart outlines (heartCurve(64))
 *  - Cursive calligraphy text ("for you", "220px Great Vibes")
 */

/**
 * Generates `n` approximately arc-length-uniform points along a parametric heart curve.
 * Normalized to roughly [-1, 1] in X and Y.
 */
export function heartCurve(n = 64) {
  const dense = 512;
  const raw = [];
  const cumLen = [0];

  for (let i = 0; i <= dense; i++) {
    const u = (i / dense) * Math.PI * 2;
    const x = 16 * Math.pow(Math.sin(u), 3);
    const y =
      13 * Math.cos(u) -
      5 * Math.cos(2 * u) -
      2 * Math.cos(3 * u) -
      Math.cos(4 * u);
    const nx = x / 17.0;
    const ny = (y + 2.2) / 16.5;
    raw.push({ x: nx, y: ny });
    if (i > 0) {
      const dx = nx - raw[i - 1].x;
      const dy = ny - raw[i - 1].y;
      cumLen.push(cumLen[i - 1] + Math.hypot(dx, dy));
    }
  }

  const totalLen = cumLen[dense];
  const pts = [];
  let cursor = 0;

  for (let i = 0; i < n; i++) {
    const targetLen = (i / n) * totalLen;
    while (cursor < dense - 1 && cumLen[cursor + 1] < targetLen) {
      cursor++;
    }
    const segLen = Math.max(1e-6, cumLen[cursor + 1] - cumLen[cursor]);
    const alpha = (targetLen - cumLen[cursor]) / segLen;
    pts.push({
      x: raw[cursor].x + (raw[cursor + 1].x - raw[cursor].x) * alpha,
      y: raw[cursor].y + (raw[cursor + 1].y - raw[cursor].y) * alpha,
    });
  }

  return pts;
}

/**
 * Samples calligraphy stroke/body coordinates from an offscreen 2D canvas.
 * Returns normalized points centered around (0, 0).
 */
export function sampleText(text, fontSpec = '220px "Great Vibes", cursive', maxPoints = 1250) {
  const width = 1024;
  const height = 380;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.5;
  ctx.font = fontSpec;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, width * 0.5, height * 0.5);
  ctx.strokeText(text, width * 0.5, height * 0.5);

  const img = ctx.getImageData(0, 0, width, height).data;
  const edgePts = [];
  const innerPts = [];

  for (let y = 2; y < height - 2; y += 2) {
    for (let x = 2; x < width - 2; x += 2) {
      const a = img[(y * width + x) * 4 + 3];
      if (a > 120) {
        const up = img[((y - 2) * width + x) * 4 + 3];
        const dn = img[((y + 2) * width + x) * 4 + 3];
        const lf = img[(y * width + (x - 2)) * 4 + 3];
        const rt = img[(y * width + (x + 2)) * 4 + 3];
        const isEdge = up < 90 || dn < 90 || lf < 90 || rt < 90;
        const nx = (x - width * 0.5) / (width * 0.5);
        const ny = (height * 0.5 - y) / (width * 0.5);
        if (isEdge) edgePts.push({ x: nx, y: ny });
        else innerPts.push({ x: nx, y: ny });
      }
    }
  }

  // Deterministic shuffle so points distribute evenly across all letters
  let seed = 42197;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const shuffle = (arr) => {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  };

  shuffle(edgePts);
  shuffle(innerPts);

  // Favor crisp outline dots (~68%) with luminous inner shimmer (~32%)
  const edgeQuota = Math.min(edgePts.length, Math.floor(maxPoints * 0.68));
  const innerQuota = Math.min(innerPts.length, maxPoints - edgeQuota);
  const selected = edgePts.slice(0, edgeQuota).concat(innerPts.slice(0, innerQuota));

  // Add subtle micro-jitter so dots look organic like hovering fireflies
  return selected.map((p) => ({
    x: p.x + (rand() - 0.5) * 0.004,
    y: p.y + (rand() - 0.5) * 0.004,
  }));
}

/**
 * Heart constellations matching the exact sky layout of the reference climax.
 * Coordinates are in sky-panel NDC space: x in [-1, 1], y in [-1, 1] (0 = center).
 */
export const HEART_SPECS = [
  // Upper-left hero heart (appears first)
  { x: -0.34, y: 0.56, scale: 0.095, points: 54, startT: 16.0, dur: 1.7 },
  // Upper-right pair (left of moon)
  { x: 0.14, y: 0.59, scale: 0.072, points: 44, startT: 16.9, dur: 1.6 },
  { x: 0.25, y: 0.51, scale: 0.062, points: 40, startT: 17.3, dur: 1.6 },
  // Flanking small hearts around "for you"
  { x: -0.45, y: 0.28, scale: 0.052, points: 36, startT: 18.0, dur: 1.6 },
  { x: 0.45, y: 0.25, scale: 0.052, points: 36, startT: 18.2, dur: 1.6 },
  // Lower small hearts floating just above the flower horizon
  { x: -0.17, y: 0.16, scale: 0.058, points: 38, startT: 18.5, dur: 1.6 },
  { x: 0.30, y: 0.14, scale: 0.060, points: 38, startT: 18.7, dur: 1.6 },
];
