import * as THREE from 'three';

/**
 * Generates paired 2048x2048 Day and Night-Twin flower/foliage texture atlases
 * arranged in a 4x4 grid (16 distinct botanical species).
 */
export function createFlowerAtlases() {
  const GRID = 4;
  const TILE = 512;
  const SIZE = GRID * TILE;

  const dayCanvas = document.createElement('canvas');
  dayCanvas.width = SIZE;
  dayCanvas.height = SIZE;
  const dayCtx = dayCanvas.getContext('2d');

  const nightCanvas = document.createElement('canvas');
  nightCanvas.width = SIZE;
  nightCanvas.height = SIZE;
  const nightCtx = nightCanvas.getContext('2d');

  // Seeded PRNG for crisp deterministic botanical shapes
  function makeRng(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function paintTile(index, drawFn) {
    const col = index % GRID;
    const row = Math.floor(index / GRID);
    const ox = col * TILE;
    const oy = row * TILE;

    // Day pass
    dayCtx.save();
    dayCtx.beginPath();
    dayCtx.rect(ox, oy, TILE, TILE);
    dayCtx.clip();
    dayCtx.translate(ox + TILE * 0.5, oy + TILE * 0.54);
    drawFn(dayCtx, false, makeRng(1000 + index * 97));
    dayCtx.restore();

    // Night bioluminescent twin pass
    nightCtx.save();
    nightCtx.beginPath();
    nightCtx.rect(ox, oy, TILE, TILE);
    nightCtx.clip();
    nightCtx.translate(ox + TILE * 0.5, oy + TILE * 0.54);
    drawFn(nightCtx, true, makeRng(1000 + index * 97));
    nightCtx.restore();
  }

  // Helper: draw ruffled organic petal with inner gradient & vein lines
  function drawRuffledPetal(ctx, rx, ry, dist, angle, colors, rng, opts = {}) {
    const {
      ruffle = 0.12,
      veins = 5,
      rimGlow = null,
      shadowAlpha = 0.25,
      notches = 3,
    } = opts;

    ctx.save();
    ctx.rotate(angle);
    ctx.translate(0, -dist);

    // Subtle soft drop shadow behind petal for 3D layering
    if (shadowAlpha > 0) {
      ctx.shadowColor = `rgba(18, 6, 12, ${shadowAlpha})`;
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 4;
    }

    ctx.beginPath();
    const steps = 28;
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * Math.PI * 2;
      const topBias = Math.max(0, -Math.cos(t));
      const wave =
        Math.sin(t * notches + rng() * 0.4) * ruffle * topBias +
        Math.sin(t * (notches * 2 + 1)) * (ruffle * 0.45) * topBias;
      const px = Math.sin(t) * rx * (1 + wave * 0.65) * (0.85 + 0.22 * topBias);
      const py = Math.cos(t) * ry * (1 + wave);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();

    const grad = ctx.createRadialGradient(0, ry * 0.45, ry * 0.08, 0, -ry * 0.2, Math.max(rx, ry) * 1.25);
    grad.addColorStop(0, colors[0]);
    grad.addColorStop(0.55, colors[1]);
    grad.addColorStop(1, colors[2]);
    ctx.fillStyle = grad;
    ctx.fill();

    // Reset shadow before drawing veins & rim
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    if (veins > 0) {
      ctx.save();
      ctx.clip();
      ctx.strokeStyle = colors[3] || 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 1.2;
      for (let v = -veins; v <= veins; v++) {
        const vx = (v / (veins + 1)) * rx * 0.85;
        ctx.beginPath();
        ctx.moveTo(vx * 0.25, ry * 0.65);
        ctx.quadraticCurveTo(vx * 0.75, 0, vx, -ry * 0.92);
        ctx.stroke();
      }
      ctx.restore();
    }

    if (rimGlow) {
      ctx.strokeStyle = rimGlow;
      ctx.lineWidth = 2.2;
      ctx.stroke();
    }

    ctx.restore();
  }

  // Helper: draw underlying green calyx/leaves around the base
  function drawBackingLeaves(ctx, count, radius, night, rng) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + (rng() - 0.5) * 0.35;
      ctx.save();
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(0, -radius * 0.15);
      ctx.quadraticCurveTo(radius * 0.32, -radius * 0.55, 0, -radius * (0.88 + rng() * 0.22));
      ctx.quadraticCurveTo(-radius * 0.32, -radius * 0.55, 0, -radius * 0.15);
      ctx.closePath();
      const g = ctx.createLinearGradient(0, 0, 0, -radius);
      if (night) {
        g.addColorStop(0, '#0a1f16');
        g.addColorStop(0.7, '#194d38');
        g.addColorStop(1, '#48d1a0');
      } else {
        g.addColorStop(0, '#1e4212');
        g.addColorStop(0.65, '#3e7322');
        g.addColorStop(1, '#68a634');
      }
      ctx.fillStyle = g;
      ctx.fill();
      ctx.restore();
    }
  }

  // Helper: glowing or golden stamen core
  function drawStamenCore(ctx, r, count, night, rng, glowColor = '#ffe484') {
    const coreGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 1.4);
    if (night) {
      coreGrad.addColorStop(0, '#ffffff');
      coreGrad.addColorStop(0.45, glowColor);
      coreGrad.addColorStop(1, 'rgba(255, 160, 80, 0)');
    } else {
      coreGrad.addColorStop(0, '#6b3e08');
      coreGrad.addColorStop(0.6, '#d48b17');
      coreGrad.addColorStop(1, 'rgba(212, 139, 23, 0)');
    }
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.4, 0, Math.PI * 2);
    ctx.fill();

    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + rng() * 0.25;
      const dist = r * (0.35 + rng() * 0.72);
      const sx = Math.cos(a) * dist;
      const sy = Math.sin(a) * dist;
      ctx.beginPath();
      ctx.arc(sx, sy, 2.2 + rng() * 2.2, 0, Math.PI * 2);
      ctx.fillStyle = night ? '#fff9d6' : i % 3 === 0 ? '#ffe570' : '#f2a922';
      ctx.fill();
    }
  }

  // 0: Blush Pink Peony (hero lush multi-ring)
  paintTile(0, (ctx, night, rng) => {
    drawBackingLeaves(ctx, 6, 205, night, rng);
    const rings = [
      { n: 10, dist: 96, rx: 68, ry: 74 },
      { n: 11, dist: 72, rx: 56, ry: 62 },
      { n: 10, dist: 48, rx: 44, ry: 48 },
      { n: 8, dist: 24, rx: 30, ry: 34 },
    ];
    rings.forEach((ring, ri) => {
      for (let i = 0; i < ring.n; i++) {
        const a = (i / ring.n) * Math.PI * 2 + ri * 0.31 + (rng() - 0.5) * 0.16;
        const colors = night
          ? ['#ff99c8', '#d92b7a', '#590832', 'rgba(255,190,225,0.2)']
          : ['#b83b64', '#f08db0', '#ffdce8', 'rgba(255,245,250,0.18)'];
        drawRuffledPetal(ctx, ring.rx, ring.ry, ring.dist, a, colors, rng, {
          ruffle: 0.16,
          notches: 4,
          rimGlow: night ? 'rgba(255, 175, 225, 0.72)' : 'rgba(255, 238, 245, 0.35)',
        });
      }
    });
    drawStamenCore(ctx, 26, 36, night, rng, '#ffd480');
  });

  // 1: Deep Crimson Garden Rose
  paintTile(1, (ctx, night, rng) => {
    drawBackingLeaves(ctx, 5, 195, night, rng);
    const rings = [
      { n: 8, dist: 86, rx: 72, ry: 66 },
      { n: 8, dist: 62, rx: 58, ry: 54 },
      { n: 7, dist: 38, rx: 44, ry: 42 },
      { n: 6, dist: 18, rx: 28, ry: 28 },
    ];
    rings.forEach((ring, ri) => {
      for (let i = 0; i < ring.n; i++) {
        const a = (i / ring.n) * Math.PI * 2 + ri * 0.42 + (rng() - 0.5) * 0.14;
        const colors = night
          ? ['#ff6b7d', '#c41434', '#38020c', 'rgba(255,140,160,0.18)']
          : ['#4f0512', '#a81124', '#e8384f', 'rgba(255,180,190,0.12)'];
        drawRuffledPetal(ctx, ring.rx, ring.ry, ring.dist, a, colors, rng, {
          ruffle: 0.1,
          notches: 2,
          rimGlow: night ? 'rgba(255, 130, 155, 0.85)' : 'rgba(255, 140, 150, 0.25)',
        });
      }
    });
    drawStamenCore(ctx, 18, 18, night, rng, '#ff9466');
  });

  // 2: Hot Magenta / Ruby Peony
  paintTile(2, (ctx, night, rng) => {
    drawBackingLeaves(ctx, 6, 200, night, rng);
    const rings = [
      { n: 10, dist: 92, rx: 64, ry: 72 },
      { n: 10, dist: 66, rx: 52, ry: 58 },
      { n: 9, dist: 40, rx: 40, ry: 44 },
      { n: 7, dist: 18, rx: 26, ry: 28 },
    ];
    rings.forEach((ring, ri) => {
      for (let i = 0; i < ring.n; i++) {
        const a = (i / ring.n) * Math.PI * 2 + ri * 0.35 + (rng() - 0.5) * 0.15;
        const colors = night
          ? ['#ff85c0', '#e01b6a', '#450321', 'rgba(255,160,210,0.22)']
          : ['#780c3a', '#d42268', '#ff70a6', 'rgba(255,210,230,0.15)'];
        drawRuffledPetal(ctx, ring.rx, ring.ry, ring.dist, a, colors, rng, {
          ruffle: 0.15,
          notches: 3,
          rimGlow: night ? 'rgba(255, 150, 210, 0.85)' : 'rgba(255, 180, 210, 0.28)',
        });
      }
    });
    drawStamenCore(ctx, 24, 30, night, rng, '#ffe082');
  });

  // 3: Bright Orange Marigold (dense pom-pom)
  paintTile(3, (ctx, night, rng) => {
    drawBackingLeaves(ctx, 6, 185, night, rng);
    const layers = [
      { n: 18, dist: 94, rx: 28, ry: 34 },
      { n: 16, dist: 72, rx: 25, ry: 30 },
      { n: 14, dist: 50, rx: 22, ry: 26 },
      { n: 11, dist: 30, rx: 18, ry: 22 },
      { n: 8, dist: 13, rx: 14, ry: 16 },
    ];
    layers.forEach((layer, li) => {
      for (let i = 0; i < layer.n; i++) {
        const a = (i / layer.n) * Math.PI * 2 + li * 0.22 + (rng() - 0.5) * 0.18;
        const colors = night
          ? ['#ffe169', '#ff7b00', '#691b00', 'rgba(255,220,120,0.2)']
          : ['#9c2c00', '#eb6300', '#ffa41b', 'rgba(255,220,140,0.14)'];
        drawRuffledPetal(ctx, layer.rx, layer.ry, layer.dist, a, colors, rng, {
          ruffle: 0.24,
          notches: 5,
          veins: 2,
          rimGlow: night ? 'rgba(255, 195, 75, 0.72)' : null,
        });
      }
    });
    drawStamenCore(ctx, 14, 16, night, rng, '#fff199');
  });

  // 4: Peach Coral Ranunculus
  paintTile(4, (ctx, night, rng) => {
    drawBackingLeaves(ctx, 5, 190, night, rng);
    for (let ring = 0; ring < 6; ring++) {
      const n = 12 - ring;
      const dist = 88 - ring * 14;
      const rad = 52 - ring * 6;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + ring * 0.45 + (rng() - 0.5) * 0.1;
        const colors = night
          ? ['#ffcfa8', '#ff6e4a', '#63140b', 'rgba(255,215,185,0.2)']
          : ['#bf3c22', '#f7885a', '#ffd4b8', 'rgba(255,240,230,0.16)'];
        drawRuffledPetal(ctx, rad, rad * 0.85, dist, a, colors, rng, {
          ruffle: 0.08,
          notches: 2,
          rimGlow: night ? 'rgba(255, 175, 130, 0.78)' : 'rgba(255, 230, 210, 0.28)',
        });
      }
    }
    drawStamenCore(ctx, 14, 14, night, rng, '#ffe4a8');
  });

  // 5: Pink-and-White Lotus / Water Lily
  paintTile(5, (ctx, night, rng) => {
    drawBackingLeaves(ctx, 5, 190, night, rng);
    const rings = [
      { n: 10, dist: 100, rx: 38, ry: 78 },
      { n: 9, dist: 74, rx: 34, ry: 66 },
      { n: 7, dist: 46, rx: 28, ry: 52 },
    ];
    rings.forEach((ring, ri) => {
      for (let i = 0; i < ring.n; i++) {
        const a = (i / ring.n) * Math.PI * 2 + ri * 0.34;
        const colors = night
          ? ['#ffffff', '#ff94c2', '#b31b67', 'rgba(255,220,240,0.24)']
          : ['#fff5f8', '#f9a8c9', '#e34284', 'rgba(255,255,255,0.25)'];
        drawRuffledPetal(ctx, ring.rx, ring.ry, ring.dist, a, colors, rng, {
          ruffle: 0.06,
          notches: 1,
          rimGlow: night ? 'rgba(255, 190, 230, 0.9)' : 'rgba(255, 240, 248, 0.45)',
        });
      }
    });
    drawStamenCore(ctx, 30, 40, night, rng, '#fff275');
  });

  // 6: Iridescent Blue-Violet Star Lily
  paintTile(6, (ctx, night, rng) => {
    drawBackingLeaves(ctx, 4, 185, night, rng);
    for (let ring = 0; ring < 2; ring++) {
      const n = 6;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + ring * (Math.PI / 6);
        const colors = night
          ? ['#ff70e0', '#40a8ff', '#c2f0ff', 'rgba(255,255,255,0.35)']
          : ['#a62edb', '#3a94f7', '#b5ecff', 'rgba(255,255,255,0.28)'];
        drawRuffledPetal(ctx, 42, 92, 92, a, colors, rng, {
          ruffle: 0.09,
          notches: 2,
          veins: 4,
          rimGlow: night ? 'rgba(160, 235, 255, 0.95)' : 'rgba(215, 245, 255, 0.45)',
        });
      }
    }
    drawStamenCore(ctx, 28, 22, night, rng, '#ffccf5');
  });

  // 7: White Jasmine / Blossom Cluster
  paintTile(7, (ctx, night, rng) => {
    drawBackingLeaves(ctx, 8, 210, night, rng);
    const centers = [
      { x: -62, y: -48, s: 0.72 },
      { x: 64, y: -42, s: 0.68 },
      { x: -48, y: 58, s: 0.7 },
      { x: 58, y: 54, s: 0.74 },
      { x: 0, y: 0, s: 0.95 },
    ];
    centers.forEach((c) => {
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.scale(c.s, c.s);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + rng() * 0.2;
        const colors = night
          ? ['#a6e3ff', '#eef9ff', '#ffffff', 'rgba(200,245,255,0.25)']
          : ['#c8d6cc', '#f4f8f5', '#ffffff', 'rgba(220,235,225,0.25)'];
        drawRuffledPetal(ctx, 28, 44, 42, a, colors, rng, {
          ruffle: 0.07,
          notches: 2,
          rimGlow: night ? 'rgba(210, 245, 255, 0.9)' : null,
        });
      }
      drawStamenCore(ctx, 12, 12, night, rng, '#d4ff9e');
      ctx.restore();
    });
  });

  // 8: Purple Lavender / Salvia Spikes
  paintTile(8, (ctx, night, rng) => {
    const spikes = [-0.26, -0.08, 0.1, 0.28];
    spikes.forEach((tilt, si) => {
      ctx.save();
      ctx.rotate(tilt);
      ctx.translate((si - 1.5) * 18, 90);
      // Stem
      ctx.strokeStyle = night ? '#1b4d3a' : '#4a7a2c';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, 110);
      ctx.lineTo(0, -250);
      ctx.stroke();

      for (let y = -20; y >= -255; y -= 16) {
        const taper = 1 - Math.abs(y + 140) / 180;
        const w = 13 + taper * 12;
        for (let side = -1; side <= 1; side++) {
          ctx.beginPath();
          ctx.ellipse(
            side * (w * 0.55) + (rng() - 0.5) * 4,
            y + (rng() - 0.5) * 4,
            w * 0.52,
            10,
            side * 0.35,
            0,
            Math.PI * 2
          );
          ctx.fillStyle = night
            ? side === 0
              ? '#e6b8ff'
              : '#9d4edd'
            : side === 0
              ? '#a87aff'
              : '#5e2c9e';
          ctx.fill();
        }
      }
      ctx.restore();
    });
  });

  // 9: Bright Green Fern Frond
  paintTile(9, (ctx, night, rng) => {
    const fronds = [-0.36, 0, 0.34];
    fronds.forEach((rot, fi) => {
      ctx.save();
      ctx.rotate(rot);
      ctx.translate(0, 130);
      const len = fi === 1 ? 330 : 275;
      ctx.strokeStyle = night ? '#277a52' : '#4c8c24';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(10, -len * 0.5, 0, -len);
      ctx.stroke();

      const pairs = 18;
      for (let p = 1; p < pairs; p++) {
        const t = p / pairs;
        const y = -t * len;
        const span = Math.sin(t * Math.PI * 0.92) * (fi === 1 ? 76 : 58);
        [-1, 1].forEach((dir) => {
          ctx.save();
          ctx.translate(0, y);
          ctx.rotate(dir * (0.95 - t * 0.25));
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.quadraticCurveTo(span * 0.5, -10, span, -2);
          ctx.quadraticCurveTo(span * 0.5, 9, 0, 2);
          ctx.closePath();
          ctx.fillStyle = night
            ? p % 2 === 0
              ? '#38b578'
              : '#1c5e3f'
            : p % 2 === 0
              ? '#6cb832'
              : '#3e7d1c';
          ctx.fill();
          if (night) {
            ctx.strokeStyle = 'rgba(130, 255, 190, 0.45)';
            ctx.lineWidth = 1;
            ctx.stroke();
          }
          ctx.restore();
        });
      }
      ctx.restore();
    });
  });

  // 10: Scarlet Red Poppy
  paintTile(10, (ctx, night, rng) => {
    drawBackingLeaves(ctx, 4, 175, night, rng);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + (rng() - 0.5) * 0.18;
      const colors = night
        ? ['#ff6e40', '#d91616', '#3d0303', 'rgba(255,140,100,0.2)']
        : ['#400404', '#e02414', '#ff6b45', 'rgba(255,180,140,0.16)'];
      drawRuffledPetal(ctx, 82, 88, 84, a, colors, rng, {
        ruffle: 0.18,
        notches: 4,
        rimGlow: night ? 'rgba(255, 135, 90, 0.85)' : null,
      });
    }
    drawStamenCore(ctx, 26, 28, night, rng, '#ffd166');
  });

  // 11: Sunny Golden Marigold / Buttercup
  paintTile(11, (ctx, night, rng) => {
    drawBackingLeaves(ctx, 5, 185, night, rng);
    const rings = [
      { n: 12, dist: 90, rx: 46, ry: 56 },
      { n: 10, dist: 60, rx: 38, ry: 44 },
      { n: 8, dist: 30, rx: 28, ry: 32 },
    ];
    rings.forEach((ring, ri) => {
      for (let i = 0; i < ring.n; i++) {
        const a = (i / ring.n) * Math.PI * 2 + ri * 0.3;
        const colors = night
          ? ['#fff394', '#ffb703', '#663800', 'rgba(255,245,170,0.24)']
          : ['#9e5b00', '#f0a800', '#ffe45e', 'rgba(255,250,200,0.2)'];
        drawRuffledPetal(ctx, ring.rx, ring.ry, ring.dist, a, colors, rng, {
          ruffle: 0.14,
          notches: 3,
          rimGlow: night ? 'rgba(255, 240, 140, 0.82)' : null,
        });
      }
    });
    drawStamenCore(ctx, 22, 24, night, rng, '#ffffff');
  });

  // 12: Icy Periwinkle / White Night Hydrangea
  paintTile(12, (ctx, night, rng) => {
    drawBackingLeaves(ctx, 6, 200, night, rng);
    for (let b = 0; b < 14; b++) {
      const ba = (b / 14) * Math.PI * 2 + rng() * 0.3;
      const bd = b < 4 ? rng() * 35 : 55 + rng() * 75;
      const bx = Math.cos(ba) * bd;
      const by = Math.sin(ba) * bd;
      ctx.save();
      ctx.translate(bx, by);
      for (let p = 0; p < 4; p++) {
        const a = (p / 4) * Math.PI * 2 + b * 0.5;
        const colors = night
          ? ['#85d4ff', '#d6f2ff', '#ffffff', 'rgba(220,250,255,0.28)']
          : ['#7aa3e8', '#bfd8ff', '#f5f9ff', 'rgba(255,255,255,0.25)'];
        drawRuffledPetal(ctx, 24, 26, 24, a, colors, rng, {
          ruffle: 0.08,
          notches: 2,
          shadowAlpha: 0.16,
          rimGlow: night ? 'rgba(185, 240, 255, 0.88)' : null,
        });
      }
      ctx.restore();
    }
    drawStamenCore(ctx, 12, 12, night, rng, '#d6f5ff');
  });

  // 13: Coral Tulip / Cup Bloom
  paintTile(13, (ctx, night, rng) => {
    drawBackingLeaves(ctx, 4, 195, night, rng);
    const rings = [
      { n: 6, dist: 76, rx: 62, ry: 78 },
      { n: 5, dist: 46, rx: 48, ry: 60 },
    ];
    rings.forEach((ring, ri) => {
      for (let i = 0; i < ring.n; i++) {
        const a = (i / ring.n) * Math.PI * 2 + ri * 0.4;
        const colors = night
          ? ['#ffd1b3', '#ff4d5a', '#590814', 'rgba(255,200,180,0.22)']
          : ['#9e1b29', '#f75454', '#ffab91', 'rgba(255,220,200,0.2)'];
        drawRuffledPetal(ctx, ring.rx, ring.ry, ring.dist, a, colors, rng, {
          ruffle: 0.07,
          notches: 2,
          rimGlow: night ? 'rgba(255, 170, 150, 0.85)' : null,
        });
      }
    });
    drawStamenCore(ctx, 20, 18, night, rng, '#ffe89e');
  });

  // 14: Pink Cosmos Cluster
  paintTile(14, (ctx, night, rng) => {
    drawBackingLeaves(ctx, 5, 185, night, rng);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + (rng() - 0.5) * 0.1;
      const colors = night
        ? ['#ffadd6', '#e62e7b', '#4d0626', 'rgba(255,200,230,0.24)']
        : ['#a81854', '#eb4687', '#ffa6cb', 'rgba(255,230,245,0.22)'];
      drawRuffledPetal(ctx, 48, 86, 86, a, colors, rng, {
        ruffle: 0.14,
        notches: 4,
        rimGlow: night ? 'rgba(255, 180, 225, 0.85)' : null,
      });
    }
    drawStamenCore(ctx, 28, 32, night, rng, '#ffe66d');
  });

  // 15: Lush Garden Foliage Leaves
  paintTile(15, (ctx, night, rng) => {
    drawBackingLeaves(ctx, 10, 215, night, rng);
    drawBackingLeaves(ctx, 6, 145, night, rng);
  });

  const dayTexture = new THREE.CanvasTexture(dayCanvas);
  dayTexture.colorSpace = THREE.SRGBColorSpace;
  dayTexture.anisotropy = 8;
  dayTexture.needsUpdate = true;

  const nightTexture = new THREE.CanvasTexture(nightCanvas);
  nightTexture.colorSpace = THREE.SRGBColorSpace;
  nightTexture.anisotropy = 8;
  nightTexture.needsUpdate = true;

  return { dayTexture, nightTexture, grid: GRID };
}
