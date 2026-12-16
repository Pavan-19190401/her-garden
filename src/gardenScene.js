import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { createFlowerAtlases } from './flowerAtlas.js';
import { heartCurve, sampleText, HEART_SPECS } from './fireflyTargets.js';

export const CYCLE_DURATION = 24.5;

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function easeInOutCubic(u) {
  const x = clamp(u, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Deterministic 2D meadow patch selector for aerial patchwork beds + winding paths.
 * Returns { isPath: bool, zone: 0..4 }
 */
function sampleMeadowField(x, z) {
  const pathCenter = Math.sin(z * 0.055) * 9.0 + Math.cos(z * 0.024) * 5.0;
  const sidePath = Math.sin(z * 0.04 + 1.9) * 14.0 - 16.0;
  const dMain = Math.abs(x - pathCenter);
  const dSide = Math.abs(x - sidePath);
  const isPath = dMain < 2.6 || (dSide < 2.0 && Math.sin(z * 0.03) > -0.2);

  const f1 = Math.sin(x * 0.085 + Math.cos(z * 0.07) * 1.6);
  const f2 = Math.cos(z * 0.095 - Math.sin(x * 0.065) * 1.4);
  const v = f1 + f2;

  let zone = 0;
  if (v < -0.95) zone = 2;      // golden yellow beds
  else if (v < -0.2) zone = 0;  // orange-red poppy beds
  else if (v < 0.45) zone = 1;  // pink & white beds
  else if (v < 1.05) zone = 3;  // blue-violet & lavender beds
  else zone = 4;                // deep rose & magenta beds

  return { isPath, zone };
}

export class HerGardenScene {
  constructor(canvas, ui) {
    this.canvas = canvas;
    this.ui = ui;

    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.paused = false;
    this.elapsed = 0;

    this.initRenderer();
    this.initSky();
    this.initGround();

    this.atlases = createFlowerAtlases();
    this.initGrass();
    this.initMosaicFlowers();
    this.initHeroFlowers();
    this.initFireflies();

    this.onResize();
    this._boundResize = () => this.onResize();
    window.addEventListener('resize', this._boundResize);
  }

  initRenderer() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.setSize(this.width, this.height, false);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;

    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(48, this.width / this.height, 0.12, 420);
    this.camForward = new THREE.Vector3(0, 0, -1);
    this.camRight = new THREE.Vector3(1, 0, 0);
    this.camUp = new THREE.Vector3(0, 1, 0);

    // Post-processing bloom for moon halo, glowing night blooms, and fireflies
    this.composer = new EffectComposer(this.renderer);
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(this.renderPass);

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(this.width, this.height),
      0.20, // strength (animated smoothly with nightfall)
      0.55, // radius
      0.84  // threshold
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());
  }

  initSky() {
    this.skyUniforms = {
      uTime: { value: 0 },
      uDusk: { value: 0 },
      uNight: { value: 0 },
      uStarFade: { value: 0 },
      uMoonHeight: { value: -0.1 },
      uMoonFade: { value: 0 },
      uSunFade: { value: 1 },
    };

    const skyGeo = new THREE.SphereGeometry(260, 48, 32);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: this.skyUniforms,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uDusk;
        uniform float uNight;
        uniform float uStarFade;
        uniform float uMoonHeight;
        uniform float uMoonFade;
        uniform float uSunFade;

        varying vec3 vDir;

        vec3 toLinear(vec3 srgb) {
          return pow(srgb, vec3(2.2));
        }

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float starLayer(vec2 uv, float scale, float density) {
          vec2 gv = fract(uv * scale) - 0.5;
          vec2 id = floor(uv * scale);
          float n = hash21(id);
          if (n < density) return 0.0;
          vec2 offs = vec2(hash21(id + 13.7), hash21(id + 71.3)) - 0.5;
          float d = length(gv - offs * 0.65);
          float size = mix(0.011, 0.028, fract(n * 31.7));
          float twinkle = 0.62 + 0.38 * sin(uTime * (2.2 + fract(n * 19.3) * 3.0) + n * 62.8);
          return smoothstep(size, 0.0, d) * twinkle;
        }

        void main() {
          vec3 dir = normalize(vDir);
          float h = clamp(dir.y, -0.15, 1.0);
          float hPos = clamp(dir.y, 0.0, 1.0);

          // Calibrated sRGB -> Linear sky palettes matching reference phases
          // 1) Golden hour (#e6cfa3 horizon -> #bd9566 -> #8e6d47 zenith)
          vec3 goldenHorizon = toLinear(vec3(0.90, 0.81, 0.64));
          vec3 goldenMid     = toLinear(vec3(0.74, 0.58, 0.40));
          vec3 goldenZenith  = toLinear(vec3(0.56, 0.43, 0.28));
          vec3 goldenSky = mix(goldenHorizon, goldenMid, smoothstep(0.0, 0.22, hPos));
          goldenSky = mix(goldenSky, goldenZenith, smoothstep(0.16, 0.68, hPos));

          // 2) Fiery coral-rose sunset (#f4693a horizon -> #df7d72 -> #b55666 zenith)
          vec3 sunsetHorizon = toLinear(vec3(0.96, 0.41, 0.23));
          vec3 sunsetMid     = toLinear(vec3(0.86, 0.49, 0.45));
          vec3 sunsetZenith  = toLinear(vec3(0.70, 0.33, 0.40));
          vec3 sunsetSky = mix(sunsetHorizon, sunsetMid, smoothstep(0.0, 0.18, hPos));
          sunsetSky = mix(sunsetSky, sunsetZenith, smoothstep(0.14, 0.62, hPos));

          // 3) Deep midnight slate-indigo (#444a59 horizon -> #242a37 -> #121620 zenith)
          vec3 nightHorizon  = toLinear(vec3(0.27, 0.29, 0.35));
          vec3 nightMid      = toLinear(vec3(0.15, 0.17, 0.22));
          vec3 nightZenith   = toLinear(vec3(0.08, 0.09, 0.13));
          vec3 nightSky = mix(nightHorizon, nightMid, smoothstep(0.0, 0.20, hPos));
          nightSky = mix(nightSky, nightZenith, smoothstep(0.16, 0.65, hPos));

          vec3 sky = mix(goldenSky, sunsetSky, uDusk);
          sky = mix(sky, nightSky, uNight);

          // Soft golden sun glow on upper-left horizon (keeps white HUD legible)
          vec3 sunDir = normalize(vec3(-0.34, 0.13, -1.0));
          float sunDot = max(dot(dir, sunDir), 0.0);
          float sunGlow = pow(sunDot, 7.0) * 0.28 + pow(sunDot, 34.0) * 0.42;
          sky += toLinear(vec3(1.0, 0.90, 0.62)) * sunGlow * uSunFade;

          // Crisp pinpoint stars
          if (uStarFade > 0.005 && hPos > 0.01) {
            vec2 starUv = vec2(atan(dir.x, -dir.z), asin(clamp(dir.y, -1.0, 1.0)));
            float s1 = starLayer(starUv, 28.0, 0.87);
            float s2 = starLayer(starUv + 4.2, 52.0, 0.91) * 0.72;
            float s3 = starLayer(starUv + 9.1, 82.0, 0.94) * 0.50;
            float horizonMask = smoothstep(0.015, 0.12, hPos);
            float starVal = (s1 + s2 + s3) * horizonMask * uStarFade;
            sky += vec3(0.95, 0.97, 1.0) * starVal * 1.15;
          }

          // Rising glowing full moon on upper-right
          if (uMoonFade > 0.005) {
            vec3 moonDir = normalize(vec3(0.285, uMoonHeight, -1.0));
            float moonAng = acos(clamp(dot(dir, moonDir), -1.0, 1.0));
            float moonRadius = 0.030;
            float moonDisc = 1.0 - smoothstep(moonRadius * 0.88, moonRadius * 1.04, moonAng);
            float moonHalo = exp(-moonAng * 17.0) * 0.24 + exp(-moonAng * 5.8) * 0.07;
            float aboveHorizon = smoothstep(-0.008, 0.025, h);
            vec3 moonColor = vec3(1.38, 1.40, 1.48);
            sky += vec3(0.65, 0.72, 0.85) * moonHalo * uMoonFade * aboveHorizon;
            sky = mix(sky, moonColor, moonDisc * uMoonFade * aboveHorizon);
          }

          // Subtle horizon mist band
          float mist = exp(-abs(h) * 32.0) * mix(0.24, 0.10, uNight);
          vec3 mistColor = mix(mix(goldenHorizon, sunsetHorizon, uDusk), nightHorizon, uNight);
          sky = mix(sky, mistColor, mist);

          gl_FragColor = vec4(sky, 1.0);
        }
      `,
    });

    this.skyMesh = new THREE.Mesh(skyGeo, skyMat);
    this.scene.add(this.skyMesh);
  }

  initGround() {
    this.groundUniforms = {
      uCamPos: { value: new THREE.Vector3() },
      uFogColor: { value: new THREE.Color('#e6cfa3') },
      uDayNightMix: { value: 0 },
      uSunsetTint: { value: 0 },
      uAerialFactor: { value: 1 },
    };

    const geo = new THREE.PlaneGeometry(380, 380, 1, 1);
    geo.rotateX(-Math.PI / 2);

    const mat = new THREE.ShaderMaterial({
      uniforms: this.groundUniforms,
      vertexShader: /* glsl */ `
        uniform vec3 uCamPos;
        varying vec3 vWorldPos;
        void main() {
          vec3 p = position;
          p.x += uCamPos.x;
          p.z += uCamPos.z;
          vWorldPos = p;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uCamPos;
        uniform vec3 uFogColor;
        uniform float uDayNightMix;
        uniform float uSunsetTint;
        uniform float uAerialFactor;
        varying vec3 vWorldPos;

        vec3 toLinear(vec3 srgb) {
          return pow(srgb, vec3(2.2));
        }

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }

        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash(i);
          float b = hash(i + vec2(1.0, 0.0));
          float c = hash(i + vec2(0.0, 1.0));
          float d = hash(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }

        void main() {
          vec2 xz = vWorldPos.xz;
          float n1 = noise(xz * 0.14);
          float n2 = noise(xz * 0.65);

          float pathC = sin(xz.y * 0.055) * 9.0 + cos(xz.y * 0.024) * 5.0;
          float pathMask = smoothstep(3.8, 1.4, abs(xz.x - pathC));

          vec3 lushGreen = mix(toLinear(vec3(0.14, 0.25, 0.07)), toLinear(vec3(0.24, 0.39, 0.10)), n1);
          vec3 pathGreen = mix(toLinear(vec3(0.22, 0.37, 0.10)), toLinear(vec3(0.35, 0.50, 0.15)), n2);
          vec3 dayCol = mix(lushGreen, pathGreen, pathMask * 0.72);

          dayCol = mix(dayCol, dayCol * vec3(1.14, 0.84, 0.72), uSunsetTint * 0.55);

          vec3 nightCol = mix(toLinear(vec3(0.05, 0.08, 0.05)), toLinear(vec3(0.09, 0.15, 0.09)), n1);
          vec3 col = mix(dayCol, nightCol, uDayNightMix);

          float dist = length(vWorldPos.xz - uCamPos.xz);
          float fogStart = mix(24.0, 58.0, uAerialFactor);
          float fogEnd = mix(115.0, 170.0, uAerialFactor);
          float fog = smoothstep(fogStart, fogEnd, dist);
          col = mix(col, uFogColor, fog);

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    this.groundMesh = new THREE.Mesh(geo, mat);
    this.groundMesh.position.y = 0;
    this.scene.add(this.groundMesh);
  }

  initGrass() {
    // 200,000 tapered curved grass blades grown in tufts
    const BLADE_COUNT = 200000;
    const SPAN_X = 32.0;
    const SPAN_Z = 40.0;

    const basePos = new Float32Array([
      -0.032, 0.0, 0.0,   0.032, 0.0, 0.0,
      -0.024, 0.34, 0.0,  0.024, 0.34, 0.0,
      -0.013, 0.68, 0.0,  0.013, 0.68, 0.0,
       0.0,   1.0,  0.0,
    ]);
    const baseV = new Float32Array([0, 0, 0.34, 0.34, 0.68, 0.68, 1.0]);
    const indices = [0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4, 4, 5, 6];

    const geo = new THREE.InstancedBufferGeometry();
    geo.index = new THREE.BufferAttribute(new Uint16Array(indices), 1);
    geo.setAttribute('position', new THREE.BufferAttribute(basePos, 3));
    geo.setAttribute('aBladeT', new THREE.BufferAttribute(baseV, 1));

    const offsets = new Float32Array(BLADE_COUNT * 3); // x, z, height
    const params = new Float32Array(BLADE_COUNT * 3);  // yaw, lean, tint

    const rng = makeRng(202612);
    let idx = 0;
    while (idx < BLADE_COUNT) {
      const tx = (rng() - 0.5) * SPAN_X;
      const tz = (rng() - 0.5) * SPAN_Z;
      const tuftH = 0.34 + rng() * 0.38;
      const bladesInTuft = Math.min(18, BLADE_COUNT - idx);

      for (let b = 0; b < bladesInTuft; b++) {
        const rad = Math.sqrt(rng()) * 0.24;
        const ang = rng() * Math.PI * 2;
        const x = tx + Math.cos(ang) * rad;
        const z = tz + Math.sin(ang) * rad;
        const h = tuftH * (0.55 + rng() * 0.6);

        offsets[idx * 3] = x;
        offsets[idx * 3 + 1] = z;
        offsets[idx * 3 + 2] = h;

        params[idx * 3] = rng() * Math.PI * 2;
        params[idx * 3 + 1] = 0.15 + rng() * 0.55;
        params[idx * 3 + 2] = rng();
        idx++;
      }
    }

    geo.setAttribute('aOffset', new THREE.InstancedBufferAttribute(offsets, 3));
    geo.setAttribute('aParam', new THREE.InstancedBufferAttribute(params, 3));
    geo.instanceCount = BLADE_COUNT;
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 500);

    this.grassUniforms = {
      uTime: { value: 0 },
      uCamPos: { value: new THREE.Vector3() },
      uFogColor: { value: new THREE.Color('#e6cfa3') },
      uDayNightMix: { value: 0 },
      uSunsetTint: { value: 0 },
      uSpan: { value: new THREE.Vector2(SPAN_X, SPAN_Z) },
      uAerialFactor: { value: 1 },
    };

    const mat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: this.grassUniforms,
      vertexShader: /* glsl */ `
        attribute float aBladeT;
        attribute vec3 aOffset;
        attribute vec3 aParam;

        uniform float uTime;
        uniform vec3 uCamPos;
        uniform vec2 uSpan;

        varying float vT;
        varying float vTint;
        varying float vDist;

        void main() {
          vec2 anchor = vec2(uCamPos.x, uCamPos.z - uSpan.y * 0.34);
          // aOffset.xy holds (x, z) world offset; aOffset.z holds blade height
          vec2 rel = mod(aOffset.xy - anchor + uSpan * 0.5, uSpan) - uSpan * 0.5;
          vec2 worldXZ = anchor + rel;

          float yaw = aParam.x;
          float lean = aParam.y;
          vT = aBladeT;
          vTint = aParam.z;

          float windPhase = worldXZ.x * 0.45 + worldXZ.y * 0.35 - uTime * 1.9;
          float wind = sin(windPhase) * 0.16 + sin(windPhase * 2.1 + 1.3) * 0.06;

          vec3 local = position;
          // Smoothly taper blade height to 0 near wrapping-box edges so aerial view has zero cutoff seam
          float edgeX = smoothstep(0.50, 0.30, abs(rel.x) / uSpan.x);
          float edgeZ = smoothstep(0.50, 0.30, abs(rel.y) / uSpan.y);
          local.y *= aOffset.z * edgeX * edgeZ;

          float bend = (lean * 0.44 + wind) * (aBladeT * aBladeT);
          local.z += bend;
          local.y -= bend * bend * 0.25;

          float c = cos(yaw);
          float s = sin(yaw);
          vec3 rotated = vec3(
            local.x * c - local.z * s,
            local.y,
            local.x * s + local.z * c
          );

          vec3 wp = vec3(worldXZ.x + rotated.x, rotated.y, worldXZ.y + rotated.z);

          vec2 dCam = wp.xz - uCamPos.xz;
          float camDist = length(dCam);
          vDist = camDist;
          if (camDist < 0.90 && uCamPos.y < 3.0) {
            float push = (1.0 - camDist / 0.90) * 0.42 * aBladeT;
            wp.xz += normalize(dCam + vec2(0.0001)) * push;
            wp.y *= mix(1.0, 0.65, 1.0 - camDist / 0.90);
          }

          gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uFogColor;
        uniform float uDayNightMix;
        uniform float uSunsetTint;
        uniform float uAerialFactor;

        varying float vT;
        varying float vTint;
        varying float vDist;

        vec3 toLinear(vec3 srgb) {
          return pow(srgb, vec3(2.2));
        }

        void main() {
          vec3 baseGreen = mix(toLinear(vec3(0.09, 0.20, 0.05)), toLinear(vec3(0.16, 0.30, 0.07)), vTint);
          vec3 tipGreen  = mix(toLinear(vec3(0.28, 0.48, 0.12)), toLinear(vec3(0.45, 0.64, 0.18)), vTint);
          vec3 dayCol = mix(baseGreen, tipGreen, pow(vT, 0.8));

          dayCol = mix(dayCol, dayCol * vec3(1.16, 0.86, 0.72), uSunsetTint * (0.30 + 0.50 * vT));

          vec3 nightBase = toLinear(vec3(0.04, 0.08, 0.05));
          vec3 nightTip  = mix(toLinear(vec3(0.11, 0.20, 0.13)), toLinear(vec3(0.18, 0.30, 0.20)), vTint);
          vec3 nightCol  = mix(nightBase, nightTip, pow(vT, 1.15));

          vec3 col = mix(dayCol, nightCol, uDayNightMix);

          float fogStart = mix(12.0, 28.0, uAerialFactor);
          float fogEnd   = mix(24.0, 56.0, uAerialFactor);
          float fog = smoothstep(fogStart, fogEnd, vDist);
          col = mix(col, uFogColor, fog);

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    this.grassMesh = new THREE.Mesh(geo, mat);
    this.grassMesh.frustumCulled = false;
    this.scene.add(this.grassMesh);
  }

  initMosaicFlowers() {
    // 11,000 colorful field mosaic flowers creating the rich aerial patchwork carpet
    const COUNT = 11000;
    const SPAN_X = 144.0;
    const SPAN_Z = 144.0;

    const plane = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = plane.index;
    geo.setAttribute('position', plane.getAttribute('position'));
    geo.setAttribute('uv', plane.getAttribute('uv'));

    const positions = new Float32Array(COUNT * 3); // x, z, scale
    const meta = new Float32Array(COUNT * 3);      // tileIndex, seed, rot

    const rng = makeRng(88421);
    const zoneTiles = [
      [10, 3, 13, 1],   // 0: scarlet poppies, orange marigolds, coral
      [0, 5, 7, 14],    // 1: pink peonies, lotus, jasmine, cosmos
      [11, 3, 4],       // 2: golden yellow & orange blooms
      [6, 8, 12, 7],    // 3: blue lilies, lavender, icy hydrangea
      [2, 0, 1, 14],    // 4: magenta & crimson roses
    ];

    let placed = 0;
    let guard = 0;
    while (placed < COUNT && guard < COUNT * 6) {
      guard++;
      const x = (rng() - 0.5) * SPAN_X;
      const z = (rng() - 0.5) * SPAN_Z;
      const { isPath, zone } = sampleMeadowField(x, z);
      if (isPath && rng() < 0.88) continue;

      const palette = zoneTiles[zone];
      const tile = palette[Math.floor(rng() * palette.length)];

      positions[placed * 3] = x;
      positions[placed * 3 + 1] = z;
      positions[placed * 3 + 2] = 0.62 + rng() * 0.58;

      meta[placed * 3] = tile;
      meta[placed * 3 + 1] = rng();
      meta[placed * 3 + 2] = (rng() - 0.5) * 0.6;
      placed++;
    }

    geo.setAttribute('aPos', new THREE.InstancedBufferAttribute(positions, 3));
    geo.setAttribute('aMeta', new THREE.InstancedBufferAttribute(meta, 3));
    geo.instanceCount = placed;

    this.mosaicUniforms = {
      uTime: { value: 0 },
      uCamPos: { value: new THREE.Vector3() },
      uDayAtlas: { value: this.atlases.dayTexture },
      uNightAtlas: { value: this.atlases.nightTexture },
      uNightGlow: { value: 0 },
      uSunsetTint: { value: 0 },
      uFogColor: { value: new THREE.Color('#e6cfa3') },
      uSpan: { value: new THREE.Vector2(SPAN_X, SPAN_Z) },
      uAerialFactor: { value: 1 },
    };

    const mat = new THREE.ShaderMaterial({
      transparent: false,
      side: THREE.DoubleSide,
      uniforms: this.mosaicUniforms,
      vertexShader: /* glsl */ `
        attribute vec3 aPos;
        attribute vec3 aMeta;

        uniform float uTime;
        uniform vec3 uCamPos;
        uniform vec2 uSpan;
        uniform float uAerialFactor;

        varying vec2 vUv;
        varying float vTile;
        varying float vSeed;
        varying float vDist;

        void main() {
          vec2 anchor = vec2(uCamPos.x, uCamPos.z - 22.0);
          // aPos.xy holds (x, z) world position; aPos.z holds flower scale
          vec2 rel = mod(aPos.xy - anchor + uSpan * 0.5, uSpan) - uSpan * 0.5;
          vec2 worldXZ = anchor + rel;

          vec3 center = vec3(worldXZ.x, 0.34 * aPos.z, worldXZ.y);
          vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
          vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
          vec3 billboardUp = normalize(mix(vec3(0.0, 1.0, 0.0), camUp, 0.45 + 0.50 * uAerialFactor));

          float sway = sin(uTime * 1.4 + aMeta.y * 25.0) * 0.04 * uv.y;
          float sz = aPos.z * mix(0.80, 1.40, uAerialFactor);
          vec3 wp = center + (right * (position.x + sway) + billboardUp * position.y) * sz;

          vUv = uv;
          vTile = aMeta.x;
          vSeed = aMeta.y;
          vDist = length(wp.xz - uCamPos.xz);

          gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uDayAtlas;
        uniform sampler2D uNightAtlas;
        uniform float uNightGlow;
        uniform float uSunsetTint;
        uniform float uAerialFactor;
        uniform vec3 uFogColor;

        varying vec2 vUv;
        varying float vTile;
        varying float vSeed;
        varying float vDist;

        void main() {
          float colIdx = mod(vTile, 4.0);
          float rowIdx = floor(vTile / 4.0);
          vec2 cellUv = (vec2(colIdx, 3.0 - rowIdx) + vUv) * 0.25;

          vec4 dayTex = texture2D(uDayAtlas, cellUv);
          if (dayTex.a < 0.38) discard;

          vec4 nightTex = texture2D(uNightAtlas, cellUv);
          float glowMix = smoothstep(vSeed * 0.55, vSeed * 0.55 + 0.40, uNightGlow);

          vec3 dayCol = dayTex.rgb;
          dayCol = mix(dayCol, dayCol * vec3(1.12, 0.86, 0.74), uSunsetTint * 0.52);

          float luma = dot(nightTex.rgb, vec3(0.299, 0.587, 0.114));
          vec3 nightCol = nightTex.rgb * mix(1.30, 1.02, smoothstep(0.55, 0.95, luma));
          vec3 col = mix(dayCol, nightCol, glowMix);

          float fogStart = mix(24.0, 58.0, uAerialFactor);
          float fogEnd   = mix(82.0, 140.0, uAerialFactor);
          float fog = smoothstep(fogStart, fogEnd, vDist);
          col = mix(col, uFogColor, fog);

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    this.mosaicMesh = new THREE.Mesh(geo, mat);
    this.mosaicMesh.frustumCulled = false;
    this.scene.add(this.mosaicMesh);
  }

  initHeroFlowers() {
    // 1,850 detailed foreground & midground flowers with staggered night-twin illumination
    const COUNT = 1850;
    const SPAN_X = 26.0;
    const SPAN_Z = 36.0;

    const plane = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = plane.index;
    geo.setAttribute('position', plane.getAttribute('position'));
    geo.setAttribute('uv', plane.getAttribute('uv'));

    const positions = new Float32Array(COUNT * 4); // x, y, z, scale
    const meta = new Float32Array(COUNT * 3);      // tile, seed, tilt

    const rng = makeRng(95042);

    const weightedSpecies = [
      0, 0, 0,   // blush pink peony
      1, 1, 1,   // crimson rose
      2, 2,      // hot magenta peony
      3, 3,      // orange marigold
      4, 4,      // peach ranunculus
      5,         // pink-white lotus
      6,         // iridescent blue star lily
      7, 7,      // white jasmine
      8,         // purple lavender
      9, 9,      // green fern frond
      10,        // red poppy
      11,        // yellow marigold
      12,        // icy night hydrangea
      13,        // coral tulip
      14,        // pink cosmos
      15,        // lush foliage
    ];

    for (let i = 0; i < COUNT; i++) {
      const laneBias = rng() < 0.68 ? (rng() - 0.5) * 14.0 : (rng() - 0.5) * SPAN_X;
      const z = (rng() - 0.5) * SPAN_Z;
      const tile = weightedSpecies[Math.floor(rng() * weightedSpecies.length)];

      const isTall = tile === 8 || tile === 9;
      const scale = isTall ? 0.68 + rng() * 0.62 : 0.48 + rng() * 0.72;
      const y = scale * (isTall ? 0.46 : 0.44 + rng() * 0.28);

      positions[i * 4] = laneBias;
      positions[i * 4 + 1] = y;
      positions[i * 4 + 2] = z;
      positions[i * 4 + 3] = scale;

      meta[i * 3] = tile;
      meta[i * 3 + 1] = rng();
      meta[i * 3 + 2] = (rng() - 0.5) * 0.26;
    }

    geo.setAttribute('aPosScale', new THREE.InstancedBufferAttribute(positions, 4));
    geo.setAttribute('aMeta', new THREE.InstancedBufferAttribute(meta, 3));
    geo.instanceCount = COUNT;

    this.flowerUniforms = {
      uTime: { value: 0 },
      uCamPos: { value: new THREE.Vector3() },
      uDayAtlas: { value: this.atlases.dayTexture },
      uNightAtlas: { value: this.atlases.nightTexture },
      uNightGlow: { value: 0 },
      uSunsetTint: { value: 0 },
      uAerialFactor: { value: 1 },
      uFogColor: { value: new THREE.Color('#e6cfa3') },
      uSpan: { value: new THREE.Vector2(SPAN_X, SPAN_Z) },
    };

    const mat = new THREE.ShaderMaterial({
      transparent: false,
      side: THREE.DoubleSide,
      uniforms: this.flowerUniforms,
      vertexShader: /* glsl */ `
        attribute vec4 aPosScale;
        attribute vec3 aMeta;

        uniform float uTime;
        uniform vec3 uCamPos;
        uniform vec2 uSpan;

        varying vec2 vUv;
        varying float vTile;
        varying float vSeed;
        varying float vDist;

        void main() {
          vec2 anchor = vec2(uCamPos.x, uCamPos.z - uSpan.y * 0.36);
          vec2 rel = mod(aPosScale.xz - anchor + uSpan * 0.5, uSpan) - uSpan * 0.5;
          vec2 worldXZ = anchor + rel;

          vec3 center = vec3(worldXZ.x, aPosScale.y, worldXZ.y);

          vec2 dCam = center.xz - uCamPos.xz;
          float flatDist = length(dCam);
          if (flatDist < 1.10 && uCamPos.y < 3.0) {
            float push = (1.0 - flatDist / 1.10) * 0.80;
            center.xz += normalize(dCam + vec2(0.0001)) * push;
            center.y -= push * 0.25;
          }

          vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
          vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
          vec3 billUp = normalize(mix(vec3(0.0, 1.0, 0.0), camUp, 0.38));

          float sway = sin(uTime * 1.55 + aMeta.y * 30.0 + worldXZ.x * 0.4) * 0.055 * uv.y;
          float tilt = aMeta.z;
          vec2 p2 = vec2(
            position.x * cos(tilt) - position.y * sin(tilt),
            position.x * sin(tilt) + position.y * cos(tilt)
          );

          vec3 wp = center + (right * (p2.x + sway) + billUp * p2.y) * aPosScale.w;

          vUv = uv;
          vTile = aMeta.x;
          vSeed = aMeta.y;
          vDist = length(wp.xz - uCamPos.xz);

          gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uDayAtlas;
        uniform sampler2D uNightAtlas;
        uniform float uNightGlow;
        uniform float uSunsetTint;
        uniform float uAerialFactor;
        uniform vec3 uFogColor;

        varying vec2 vUv;
        varying float vTile;
        varying float vSeed;
        varying float vDist;

        void main() {
          float colIdx = mod(vTile, 4.0);
          float rowIdx = floor(vTile / 4.0);
          vec2 cellUv = (vec2(colIdx, 3.0 - rowIdx) + vUv) * 0.25;

          vec4 dayTex = texture2D(uDayAtlas, cellUv);
          if (dayTex.a < 0.44) discard;

          vec4 nightTex = texture2D(uNightAtlas, cellUv);
          float glowMix = smoothstep(vSeed * 0.58, vSeed * 0.58 + 0.36, uNightGlow);

          vec3 dayCol = dayTex.rgb;
          dayCol = mix(dayCol, dayCol * vec3(1.16, 0.86, 0.74), uSunsetTint * 0.55);

          // Keep bright white blooms crisp while letting ruby/magenta/amber glow richly
          float luma = dot(nightTex.rgb, vec3(0.299, 0.587, 0.114));
          vec3 nightCol = nightTex.rgb * mix(1.36, 1.03, smoothstep(0.55, 0.95, luma));
          vec3 col = mix(dayCol, nightCol, glowMix);

          float fogStart = mix(15.0, 44.0, uAerialFactor);
          float fogEnd   = mix(30.0, 86.0, uAerialFactor);
          float fog = smoothstep(fogStart, fogEnd, vDist);
          col = mix(col, uFogColor, fog);

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    this.flowerMesh = new THREE.Mesh(geo, mat);
    this.flowerMesh.frustumCulled = false;
    this.scene.add(this.flowerMesh);
  }

  initFireflies() {
    this.textPointCount = 1100;
    const textPoints = sampleText('for you', '220px "Great Vibes", cursive', this.textPointCount);
    const heartEntries = [];
    for (const h of HEART_SPECS) {
      const pts = heartCurve(h.points);
      for (const p of pts) {
        heartEntries.push({
          x: h.x + p.x * h.scale,
          y: h.y + p.y * h.scale,
          startT: h.startT,
          dur: h.dur,
        });
      }
    }

    const AMBIENT_COUNT = 380;
    const TOTAL = this.textPointCount + heartEntries.length + AMBIENT_COUNT;

    const dummyPos = new Float32Array(TOTAL * 3);
    const seeds = new Float32Array(TOTAL * 3);
    const targetNDC = new Float32Array(TOTAL * 2);
    const timing = new Float32Array(TOTAL * 2);
    const kinds = new Float32Array(TOTAL);

    const rng = makeRng(77123);

    for (let i = 0; i < TOTAL; i++) {
      seeds[i * 3] = rng();
      seeds[i * 3 + 1] = rng();
      seeds[i * 3 + 2] = rng();

      if (i < this.textPointCount) {
        const pt = textPoints[i % Math.max(1, textPoints.length)];
        targetNDC[i * 2] = pt.x * 0.68;
        targetNDC[i * 2 + 1] = pt.y * 0.68 + 0.32;
        const sweep = clamp((pt.x + 0.65) / 1.3, 0, 1);
        timing[i * 2] = 17.6 + sweep * 1.45 + (rng() - 0.5) * 0.35;
        timing[i * 2 + 1] = 1.65;
        kinds[i] = 2.0;
      } else if (i < this.textPointCount + heartEntries.length) {
        const h = heartEntries[i - this.textPointCount];
        targetNDC[i * 2] = h.x;
        targetNDC[i * 2 + 1] = h.y;
        timing[i * 2] = h.startT + (rng() - 0.5) * 0.25;
        timing[i * 2 + 1] = h.dur;
        kinds[i] = 1.0;
      } else {
        targetNDC[i * 2] = 0;
        targetNDC[i * 2 + 1] = 0;
        timing[i * 2] = 999.0;
        timing[i * 2 + 1] = 1.0;
        kinds[i] = 0.0;
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(dummyPos, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3));
    this.fireflyTargetAttr = new THREE.BufferAttribute(targetNDC, 2);
    geo.setAttribute('aTarget', this.fireflyTargetAttr);
    this.fireflyTimingAttr = new THREE.BufferAttribute(timing, 2);
    geo.setAttribute('aTiming', this.fireflyTimingAttr);
    geo.setAttribute('aKind', new THREE.BufferAttribute(kinds, 1));

    this.fireflyUniforms = {
      uTime: { value: 0 },
      uCycleTime: { value: 0 },
      uCamPos: { value: new THREE.Vector3() },
      uCamFwd: { value: new THREE.Vector3(0, 0, -1) },
      uCamRight: { value: new THREE.Vector3(1, 0, 0) },
      uCamUp: { value: new THREE.Vector3(0, 1, 0) },
      uSkySpan: { value: new THREE.Vector2(12, 8) },
      uFireflyAlpha: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 1.75) },
    };

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: this.fireflyUniforms,
      vertexShader: /* glsl */ `
        attribute vec3 aSeed;
        attribute vec2 aTarget;
        attribute vec2 aTiming;
        attribute float aKind;

        uniform float uTime;
        uniform float uCycleTime;
        uniform vec3 uCamPos;
        uniform vec3 uCamFwd;
        uniform vec3 uCamRight;
        uniform vec3 uCamUp;
        uniform vec2 uSkySpan;
        uniform float uFireflyAlpha;
        uniform float uPixelRatio;

        varying float vAlpha;
        varying float vKind;
        varying float vSeed;

        vec3 wanderPos(vec3 seed, float t) {
          vec2 span = vec2(26.0, 28.0);
          vec2 anchor = vec2(uCamPos.x, uCamPos.z - 12.0);
          vec2 baseXZ = (seed.xy - 0.5) * span;
          vec2 drift = vec2(
            sin(t * 0.42 + seed.z * 25.0) * 2.2,
            cos(t * 0.36 + seed.x * 25.0) * 2.2
          );
          vec2 rel = mod(baseXZ + drift - anchor + span * 0.5, span) - span * 0.5;
          vec2 wxz = anchor + rel;
          float wy = 0.45 + fract(seed.z + t * 0.055) * 6.4 + sin(t * 1.4 + seed.x * 18.0) * 0.35;
          return vec3(wxz.x, wy, wxz.y);
        }

        void main() {
          vec3 wPos = wanderPos(aSeed, uTime);

          vec3 skyCenter = uCamPos + uCamFwd * 18.0;
          vec3 targetPos = skyCenter
            + uCamRight * (aTarget.x * uSkySpan.x)
            + uCamUp    * (aTarget.y * uSkySpan.y);

          targetPos += uCamRight * sin(uTime * 1.9 + aSeed.x * 40.0) * 0.022;
          targetPos += uCamUp    * cos(uTime * 1.6 + aSeed.y * 40.0) * 0.022;

          float q = 0.0;
          if (aKind > 0.5) {
            float raw = clamp((uCycleTime - aTiming.x) / aTiming.y, 0.0, 1.0);
            q = raw * raw * (3.0 - 2.0 * raw);
          }

          vec3 curl = vec3(
            sin(uTime * 1.5 + aSeed.y * 31.4) * 2.4,
            cos(uTime * 1.3 + aSeed.z * 27.1) * 1.8 + 0.8,
            sin(uTime * 1.2 + aSeed.x * 23.7) * 1.6
          );
          vec3 pos = mix(wPos, targetPos, q) + curl * sin(q * 3.14159265);

          vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
          gl_Position = projectionMatrix * mvPosition;

          float baseSize = aKind > 1.5 ? 11.5 : (aKind > 0.5 ? 13.5 : mix(11.0, 22.0, aSeed.y));
          float pulse = 0.78 + 0.22 * sin(uTime * (2.5 + aSeed.z * 3.0) + aSeed.x * 50.0);
          gl_PointSize = (baseSize * pulse * uPixelRatio) / max(1.0, -mvPosition.z * 0.14);

          float ambientVis = aKind < 0.5 ? uFireflyAlpha : max(uFireflyAlpha * 0.45, smoothstep(0.0, 0.35, q));
          vAlpha = ambientVis * pulse;
          vKind = aKind;
          vSeed = aSeed.x;
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vAlpha;
        varying float vKind;
        varying float vSeed;

        void main() {
          vec2 c = gl_PointCoord - vec2(0.5);
          float d = length(c);
          if (d > 0.5) discard;

          float core = smoothstep(0.26, 0.02, d);
          float halo = exp(-d * 8.0) * 0.52;
          float intensity = (core * 1.08 + halo) * vAlpha;

          vec3 warmGold = vec3(1.12, 0.98, 0.72);
          vec3 blushWhite = vec3(1.15, 1.06, 1.12);
          vec3 col = vKind > 0.5 ? mix(warmGold, blushWhite, 0.45 + 0.3 * vSeed) : warmGold;

          gl_FragColor = vec4(col, clamp(intensity, 0.0, 1.0));
        }
      `,
    });

    this.fireflies = new THREE.Points(geo, mat);
    this.fireflies.frustumCulled = false;
    this.scene.add(this.fireflies);
  }

  refreshFireflyTextTargets() {
    if (!this.fireflyTargetAttr || !this.fireflyTimingAttr) return;
    const textPoints = sampleText('for you', '220px "Great Vibes", cursive', this.textPointCount);
    if (!textPoints.length) return;

    const targetArr = this.fireflyTargetAttr.array;
    const timingArr = this.fireflyTimingAttr.array;
    const rng = makeRng(91234);

    for (let i = 0; i < this.textPointCount; i++) {
      const pt = textPoints[i % textPoints.length];
      targetArr[i * 2] = pt.x * 0.68;
      targetArr[i * 2 + 1] = pt.y * 0.68 + 0.32;
      const sweep = clamp((pt.x + 0.65) / 1.3, 0, 1);
      timingArr[i * 2] = 17.6 + sweep * 1.45 + (rng() - 0.5) * 0.35;
    }

    this.fireflyTargetAttr.needsUpdate = true;
    this.fireflyTimingAttr.needsUpdate = true;
  }

  onResize() {
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    const aspect = this.width / Math.max(1, this.height);

    this.camera.aspect = aspect;
    this.camera.fov = aspect < 0.85 ? 58 : aspect < 1.25 ? 52 : 46;
    this.camera.updateProjectionMatrix();

    const pr = Math.min(window.devicePixelRatio || 1, 1.75);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(this.width, this.height, false);
    this.composer.setSize(this.width, this.height);
    this.bloomPass.setSize(this.width, this.height);

    if (this.fireflyUniforms) {
      this.fireflyUniforms.uPixelRatio.value = pr;
      const dist = 18.0;
      const halfH = Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5)) * dist;
      const halfW = halfH * aspect;
      const spanX = Math.min(halfW * 0.96, halfH * 1.35);
      const spanY = halfH * 0.88;
      this.fireflyUniforms.uSkySpan.value.set(spanX, spanY);
    }
  }

  update(dt) {
    if (this.paused) return;

    this.elapsed += dt;
    const t = this.elapsed % CYCLE_DURATION;

    // 1. Camera choreography: spiral down from the sky into her garden
    const k = 1.0 - easeInOutCubic(t / 4.6);
    const angle = 1.35 * k * k;
    const eye = 1.26;
    const walkZ = -t * 1.42;
    const walkX = Math.sin(t * 0.18) * 0.55;

    const backX = Math.sin(angle) * 30.0 * k;
    const backZ = Math.cos(angle) * 30.0 * k;

    const camX = walkX + backX;
    const camY = eye + 19.0 * k + (1.0 - k) * Math.sin(t * 0.85) * 0.035;
    const camZ = walkZ + backZ;

    this.camera.position.set(camX, camY, camZ);

    const lookX = walkX * 0.85 + Math.sin(t * 0.16) * 0.35 * (1.0 - k);
    const lookY = k * -1.4 + (1.0 - k) * 0.18;
    const lookZ = walkZ - (9.5 + (1.0 - k) * 4.5);
    this.camera.lookAt(lookX, lookY, lookZ);
    this.camera.updateMatrixWorld();

    this.camForward.set(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
    this.camRight.set(1, 0, 0).applyQuaternion(this.camera.quaternion).normalize();
    this.camUp.set(0, 1, 0).applyQuaternion(this.camera.quaternion).normalize();

    this.skyMesh.position.copy(this.camera.position);

    // 2. Time-of-day progression (18:35 golden hour -> 21:08 midnight)
    const dusk = smoothstep(5.4, 9.6, t);
    const night = smoothstep(9.6, 15.2, t);
    const starFade = smoothstep(8.2, 14.4, t);
    const sunFade = 1.0 - smoothstep(4.8, 9.2, t);
    const moonRiseProgress = smoothstep(10.8, 16.4, t);
    const moonHeight = -0.04 + moonRiseProgress * 0.295;
    const moonFade = smoothstep(10.6, 12.6, t);

    const nightGlow = smoothstep(12.2, 16.8, t);
    const fireflyAlpha = smoothstep(12.0, 15.2, t);

    this.skyUniforms.uTime.value = this.elapsed;
    this.skyUniforms.uDusk.value = dusk;
    this.skyUniforms.uNight.value = night;
    this.skyUniforms.uStarFade.value = starFade;
    this.skyUniforms.uMoonHeight.value = moonHeight;
    this.skyUniforms.uMoonFade.value = moonFade;
    this.skyUniforms.uSunFade.value = sunFade;

    // Linear horizon fog colors (matching SkyShader toLinear sRGB palettes)
    const cGolden = new THREE.Color().setRGB(0.90, 0.81, 0.64, THREE.SRGBColorSpace);
    const cSunset = new THREE.Color().setRGB(0.96, 0.41, 0.23, THREE.SRGBColorSpace);
    const cNight  = new THREE.Color().setRGB(0.27, 0.29, 0.35, THREE.SRGBColorSpace);
    const fogColor = cGolden.clone().lerp(cSunset, dusk).lerp(cNight, night);

    const sunsetTint = dusk * (1.0 - night);

    this.groundUniforms.uCamPos.value.copy(this.camera.position);
    this.groundUniforms.uFogColor.value.copy(fogColor);
    this.groundUniforms.uDayNightMix.value = night;
    this.groundUniforms.uSunsetTint.value = sunsetTint;
    this.groundUniforms.uAerialFactor.value = k;

    this.grassUniforms.uTime.value = this.elapsed;
    this.grassUniforms.uCamPos.value.copy(this.camera.position);
    this.grassUniforms.uFogColor.value.copy(fogColor);
    this.grassUniforms.uDayNightMix.value = night;
    this.grassUniforms.uSunsetTint.value = sunsetTint;
    this.grassUniforms.uAerialFactor.value = k;

    this.mosaicUniforms.uTime.value = this.elapsed;
    this.mosaicUniforms.uCamPos.value.copy(this.camera.position);
    this.mosaicUniforms.uFogColor.value.copy(fogColor);
    this.mosaicUniforms.uNightGlow.value = nightGlow;
    this.mosaicUniforms.uSunsetTint.value = sunsetTint;
    this.mosaicUniforms.uAerialFactor.value = k;

    this.flowerUniforms.uTime.value = this.elapsed;
    this.flowerUniforms.uCamPos.value.copy(this.camera.position);
    this.flowerUniforms.uFogColor.value.copy(fogColor);
    this.flowerUniforms.uNightGlow.value = nightGlow;
    this.flowerUniforms.uSunsetTint.value = sunsetTint;
    this.flowerUniforms.uAerialFactor.value = k;

    this.fireflyUniforms.uTime.value = this.elapsed;
    this.fireflyUniforms.uCycleTime.value = t;
    this.fireflyUniforms.uCamPos.value.copy(this.camera.position);
    this.fireflyUniforms.uCamFwd.value.copy(this.camForward);
    this.fireflyUniforms.uCamRight.value.copy(this.camRight);
    this.fireflyUniforms.uCamUp.value.copy(this.camUp);
    this.fireflyUniforms.uFireflyAlpha.value = fireflyAlpha;

    this.bloomPass.strength = 0.18 + nightGlow * 0.22;
    this.bloomPass.threshold = 0.85 - nightGlow * 0.08;

    // 3. UI Overlays
    if (this.ui) {
      const introIn = smoothstep(0.15, 0.75, t);
      const introOut = 1.0 - smoothstep(3.45, 4.45, t);
      const introOp = introIn * introOut;
      this.ui.introOverlay.style.opacity = introOp.toFixed(3);
      this.ui.introOverlay.style.transform = `translateX(-50%) translateY(${((1 - introIn) * 8).toFixed(1)}px)`;

      const hudIn = smoothstep(4.5, 5.1, t);
      const hudOut = 1.0 - smoothstep(17.9, 18.8, t);
      this.ui.timeHud.style.opacity = (hudIn * hudOut).toFixed(3);

      const clockProg = clamp((t - 4.6) / (18.8 - 4.6), 0, 1);
      const totalMinutes = Math.floor(18 * 60 + 35 + clockProg * 147);
      const hh = Math.floor(totalMinutes / 60);
      const mm = totalMinutes % 60;
      this.ui.timeText.textContent = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
      this.ui.timeIcon.textContent = totalMinutes >= 19 * 60 + 32 ? '☾' : '☀';

      const fadeEnd = smoothstep(23.35, 24.45, t);
      const fadeStart = 1.0 - smoothstep(0.0, 0.65, t);
      const veilOp = this.elapsed > 1.0 ? Math.max(fadeEnd, fadeStart) : 0.0;
      this.ui.loopVeil.style.opacity = veilOp.toFixed(3);
    }
  }

  render() {
    this.composer.render();
  }

  restart() {
    this.elapsed = 0;
  }

  togglePause() {
    this.paused = !this.paused;
  }

  dispose() {
    window.removeEventListener('resize', this._boundResize);
    this.renderer.dispose();
  }
}
