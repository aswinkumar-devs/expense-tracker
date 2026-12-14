import { memo, useEffect, useRef } from 'react';
import * as THREE from 'three';

type WaveLayerConfig = {
  baseX: number;
  tilt: number;
  amp1: number;
  amp2: number;
  freq1: number;
  freq2: number;
  freq3: number;
  speed1: number;
  speed2: number;
  speed3: number;
  tideSpeed: number;
  tideAmp: number;
  phase: number;
  opacity: number;
  deepColor: string;
  midColor: string;
  crestColor: string;
  foamColor: string;
};

// 6 layered ocean beach waves matching the Calendar's royal-blue-to-sky palette
// Covers ~50% (half screen) at top-left, tapering gracefully toward bottom-left
// Uses non-uniform spacings & incommensurable speeds so waves feel organic, never mechanical
const WAVE_LAYERS: WaveLayerConfig[] = [
  {
    baseX: 0.32,
    tilt: 0.36,
    amp1: 0.038,
    amp2: 0.019,
    freq1: 5.7,
    freq2: 11.3,
    freq3: 17.9,
    speed1: 0.43,
    speed2: 0.71,
    speed3: 1.07,
    tideSpeed: 0.31,
    tideAmp: 0.042,
    phase: 0.2,
    opacity: 0.33,
    deepColor: '#172554',
    midColor: '#1e40af',
    crestColor: '#2563eb',
    foamColor: '#93c5fd',
  },
  {
    baseX: 0.265,
    tilt: 0.32,
    amp1: 0.034,
    amp2: 0.017,
    freq1: 6.9,
    freq2: 13.7,
    freq3: 20.3,
    speed1: 0.57,
    speed2: 0.89,
    speed3: 1.29,
    tideSpeed: 0.41,
    tideAmp: 0.046,
    phase: 1.73,
    opacity: 0.36,
    deepColor: '#1e3a8a',
    midColor: '#1d4ed8',
    crestColor: '#3b82f6',
    foamColor: '#bae6fd',
  },
  {
    baseX: 0.215,
    tilt: 0.29,
    amp1: 0.032,
    amp2: 0.015,
    freq1: 7.8,
    freq2: 15.1,
    freq3: 22.7,
    speed1: 0.67,
    speed2: 1.03,
    speed3: 1.41,
    tideSpeed: 0.49,
    tideAmp: 0.042,
    phase: 2.91,
    opacity: 0.38,
    deepColor: '#1e40af',
    midColor: '#2563eb',
    crestColor: '#0ea5e9',
    foamColor: '#bae6fd',
  },
  {
    baseX: 0.175,
    tilt: 0.26,
    amp1: 0.028,
    amp2: 0.014,
    freq1: 8.9,
    freq2: 16.7,
    freq3: 24.3,
    speed1: 0.79,
    speed2: 1.13,
    speed3: 1.53,
    tideSpeed: 0.59,
    tideAmp: 0.038,
    phase: 4.17,
    opacity: 0.4,
    deepColor: '#1d4ed8',
    midColor: '#0284c7',
    crestColor: '#38bdf8',
    foamColor: '#e0f2fe',
  },
  {
    baseX: 0.135,
    tilt: 0.23,
    amp1: 0.025,
    amp2: 0.012,
    freq1: 10.1,
    freq2: 18.3,
    freq3: 26.9,
    speed1: 0.87,
    speed2: 1.27,
    speed3: 1.67,
    tideSpeed: 0.68,
    tideAmp: 0.034,
    phase: 5.12,
    opacity: 0.41,
    deepColor: '#1d4ed8',
    midColor: '#0284c7',
    crestColor: '#38bdf8',
    foamColor: '#e0f2fe',
  },
  {
    baseX: 0.095,
    tilt: 0.19,
    amp1: 0.021,
    amp2: 0.01,
    freq1: 11.7,
    freq2: 20.1,
    freq3: 29.3,
    speed1: 0.97,
    speed2: 1.39,
    speed3: 1.81,
    tideSpeed: 0.77,
    tideAmp: 0.03,
    phase: 6.28,
    opacity: 0.44,
    deepColor: '#0369a1',
    midColor: '#0ea5e9',
    crestColor: '#7dd3fc',
    foamColor: '#ffffff',
  },
];

const VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uScaleX;
  uniform float uBaseX;
  uniform float uTilt;
  uniform float uAmp1;
  uniform float uAmp2;
  uniform float uFreq1;
  uniform float uFreq2;
  uniform float uFreq3;
  uniform float uSpeed1;
  uniform float uSpeed2;
  uniform float uSpeed3;
  uniform float uTideSpeed;
  uniform float uTideAmp;
  uniform float uPhase;

  varying vec2 vUv;
  varying float vCrestEnergy;
  varying vec2 vWorldPos;

  void main() {
    vUv = uv;
    float yNorm = position.y + 0.5;
    float angleOffset = (yNorm - 0.5) * uTilt;

    // Multi-harmonic travelling surf ripples with varying wavelength & amplitude along shore
    float lengthMod = 0.78 + 0.36 * sin(yNorm * 2.3 + uTime * 0.21 + uPhase * 1.3);
    float w1 = sin(yNorm * uFreq1 - uTime * uSpeed1 + uPhase + 0.45 * sin(yNorm * 3.1 + uTime * 0.19));
    float w2 = sin(yNorm * uFreq2 + uTime * uSpeed2 + uPhase * 1.7);
    float w3 = cos(yNorm * uFreq3 - uTime * uSpeed3 + uPhase * 0.6);
    float ripple = (w1 * uAmp1 + w2 * uAmp2 + w3 * (uAmp1 * 0.34)) * lengthMod;

    // Non-uniform beach surge: varying reach along top/mid/bottom so waves never feel robotic
    float tideArg = uTime * uTideSpeed + uPhase + yNorm * 1.45;
    float gust = sin(uTime * (uTideSpeed * 0.618) + yNorm * 2.7 + uPhase * 2.1);
    float surge = (0.65 * sin(tideArg) + 0.22 * sin(tideArg * 1.618) + 0.35 * gust) * uTideAmp;

    float crestX = max(0.01, (uBaseX + angleOffset + surge + ripple) * uScaleX);
    float leftX = -0.25;
    float finalX = mix(leftX, crestX, uv.x);

    vCrestEnergy = 0.5 + 0.5 * w1;
    vWorldPos = vec2(finalX, yNorm);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(finalX, yNorm, position.z, 1.0);
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uPhase;
  uniform float uOpacity;
  uniform float uAspect;
  uniform vec3 uDeepColor;
  uniform vec3 uMidColor;
  uniform vec3 uCrestColor;
  uniform vec3 uFoamColor;

  varying vec2 vUv;
  varying float vCrestEnergy;
  varying vec2 vWorldPos;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float glitterLayer(vec2 coord, float scale, float density, float speedMul) {
    vec2 grid = coord * scale;
    vec2 id = floor(grid);
    vec2 f = fract(grid) - 0.5;

    float rnd = hash21(id + uPhase * 1.7);
    if (rnd < density) return 0.0;

    // Offset glint slightly within its cell so grid doesn't look rigid
    vec2 offset = vec2(hash21(id + 11.3) - 0.5, hash21(id + 27.9) - 0.5) * 0.52;
    vec2 d = f - offset;
    float dist = length(d);

    float core = smoothstep(0.24, 0.0, dist);
    float star = exp(-abs(d.x) * 26.0) * exp(-abs(d.y) * 9.0) + exp(-abs(d.y) * 26.0) * exp(-abs(d.x) * 9.0);
    float shape = max(core * 0.85, star * 0.55 * smoothstep(0.38, 0.0, dist));

    float twinkle = pow(0.5 + 0.5 * sin(uTime * (1.7 + rnd * 2.9) * speedMul + rnd * 62.83 + uPhase), 5.5);
    return shape * twinkle;
  }

  void main() {
    float x = vUv.x;
    vec3 water = mix(uDeepColor, uMidColor, smoothstep(0.05, 0.72, x));
    water = mix(water, uCrestColor, smoothstep(0.68, 0.96, x));

    // Soft glowing seafoam lip along the wave crest
    float foamShimmer = 0.65 + 0.35 * sin(vUv.y * 36.0 - uTime * 1.6 + uPhase);
    float foamBand = smoothstep(0.925, 0.992, x) * (0.55 + 0.45 * vCrestEnergy) * foamShimmer;
    vec3 color = mix(water, uFoamColor, clamp(foamBand * 0.85, 0.0, 1.0));

    // Subtle sunlit water glitter across the wave body and near the foam crests
    vec2 aspectPos = vec2(vWorldPos.x * uAspect, vWorldPos.y);
    vec2 flowPos = aspectPos + vec2(-uTime * 0.012, uTime * 0.018);
    float g1 = glitterLayer(flowPos, 28.0, 0.87, 1.0);
    float g2 = glitterLayer(aspectPos + vec2(uTime * 0.008, -uTime * 0.014), 44.0, 0.91, 1.25);
    float glintMask = smoothstep(0.28, 0.93, x) * (0.45 + 0.55 * vCrestEnergy);
    float glint = clamp((g1 * 0.85 + g2 * 0.75) * glintMask, 0.0, 1.0);
    color = mix(color, vec3(0.92, 0.98, 1.0), glint * 0.88);

    // Crisp smooth anti-aliased edge at the wave boundary
    float edgeAlpha = 1.0 - smoothstep(0.992, 1.0, x);
    float depthAlpha = mix(0.72, 1.0, smoothstep(0.2, 0.95, x));
    float alpha = (uOpacity * depthAlpha + foamBand * 0.22 + glint * 0.28) * edgeAlpha;

    gl_FragColor = vec4(color, clamp(alpha, 0.0, 0.9));
  }
`;

const GLITTER_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uScaleX;
  uniform float uPixelRatio;

  attribute float aSize;
  attribute float aPhase;
  attribute float aSpeed;
  attribute float aDrift;

  varying float vTwinkle;
  varying float vTint;

  void main() {
    float y = mod(position.y + uTime * aDrift * 0.014, 1.05) - 0.025;
    float swayX = sin(uTime * aSpeed * 0.55 + aPhase + y * 5.0) * 0.016;
    float x = max(0.01, (position.x + swayX) * uScaleX);

    float tw = 0.5 + 0.5 * sin(uTime * (1.8 + aSpeed * 1.4) + aPhase);
    vTwinkle = pow(tw, 3.2);
    vTint = fract(aPhase * 0.3183);

    gl_PointSize = aSize * uPixelRatio * (0.55 + 0.65 * vTwinkle);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(x, y, position.z, 1.0);
  }
`;

const GLITTER_FRAGMENT_SHADER = /* glsl */ `
  varying float vTwinkle;
  varying float vTint;

  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float dist = length(p);
    if (dist > 0.5) discard;

    // Soft glowing center + crisp 4-point star sparkle
    float glow = exp(-dist * 7.5);
    float crossSpark = exp(-abs(p.x) * 20.0) * exp(-abs(p.y) * 6.5) + exp(-abs(p.y) * 20.0) * exp(-abs(p.x) * 6.5);
    float intensity = clamp(glow * 0.8 + crossSpark * 0.55 * (1.0 - dist * 2.0), 0.0, 1.0);

    vec3 iceBlue = vec3(0.72, 0.92, 1.0);
    vec3 skyWhite = vec3(0.95, 0.99, 1.0);
    vec3 color = mix(iceBlue, skyWhite, vTint * 0.6 + vTwinkle * 0.4);

    float alpha = intensity * (0.14 + 0.72 * vTwinkle);
    gl_FragColor = vec4(color, alpha);
  }
`;

export const DnaWaveBackground = memo(function DnaWaveBackground() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: true,
        powerPreference: 'low-power',
      });
    } catch {
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(0, 1, 1, 0, 0.1, 10);
    camera.position.z = 5;

    const geometry = new THREE.PlaneGeometry(1, 1.35, 22, 110);
    const materials: THREE.ShaderMaterial[] = [];

    const getWidthScale = () => {
      const w = window.innerWidth || 390;
      return w > 900 ? 0.65 : w > 640 ? 0.8 : 1.0;
    };

    const initialScale = getWidthScale();
    const initialAspect = (window.innerWidth || 390) / (window.innerHeight || 844);
    const initialPixelRatio = Math.min(window.devicePixelRatio || 1, 2);

    WAVE_LAYERS.forEach((cfg, idx) => {
      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        vertexShader: VERTEX_SHADER,
        fragmentShader: FRAGMENT_SHADER,
        uniforms: {
          uTime: { value: 0 },
          uScaleX: { value: initialScale },
          uAspect: { value: initialAspect },
          uBaseX: { value: cfg.baseX },
          uTilt: { value: cfg.tilt },
          uAmp1: { value: cfg.amp1 },
          uAmp2: { value: cfg.amp2 },
          uFreq1: { value: cfg.freq1 },
          uFreq2: { value: cfg.freq2 },
          uFreq3: { value: cfg.freq3 },
          uSpeed1: { value: cfg.speed1 },
          uSpeed2: { value: cfg.speed2 },
          uSpeed3: { value: cfg.speed3 },
          uTideSpeed: { value: cfg.tideSpeed },
          uTideAmp: { value: cfg.tideAmp },
          uPhase: { value: cfg.phase },
          uOpacity: { value: cfg.opacity },
          uDeepColor: { value: new THREE.Color(cfg.deepColor) },
          uMidColor: { value: new THREE.Color(cfg.midColor) },
          uCrestColor: { value: new THREE.Color(cfg.crestColor) },
          uFoamColor: { value: new THREE.Color(cfg.foamColor) },
        },
      });
      materials.push(mat);
      const mesh = new THREE.Mesh(geometry, mat);
      mesh.position.z = idx * 0.1;
      scene.add(mesh);
    });

    // Subtle floating glitter particles shimmering inside the wave ribbons
    const GLITTER_COUNT = 64;
    const gPositions = new Float32Array(GLITTER_COUNT * 3);
    const gSizes = new Float32Array(GLITTER_COUNT);
    const gPhases = new Float32Array(GLITTER_COUNT);
    const gSpeeds = new Float32Array(GLITTER_COUNT);
    const gDrifts = new Float32Array(GLITTER_COUNT);

    for (let i = 0; i < GLITTER_COUNT; i++) {
      const y = (i + 0.5) / GLITTER_COUNT + (Math.random() - 0.5) * 0.04;
      const clampedY = Math.max(0.02, Math.min(0.98, y));
      const envelopeMax = 0.31 + (clampedY - 0.5) * 0.34;
      const x = 0.02 + Math.pow(Math.random(), 0.72) * Math.max(0.08, envelopeMax - 0.02);

      gPositions[i * 3] = x;
      gPositions[i * 3 + 1] = clampedY;
      gPositions[i * 3 + 2] = 0.68 + Math.random() * 0.12;
      gSizes[i] = 5.5 + Math.random() * 9.5;
      gPhases[i] = Math.random() * Math.PI * 2;
      gSpeeds[i] = 0.65 + Math.random() * 0.95;
      gDrifts[i] = 0.4 + Math.random() * 0.9;
    }

    const glitterGeo = new THREE.BufferGeometry();
    glitterGeo.setAttribute('position', new THREE.BufferAttribute(gPositions, 3));
    glitterGeo.setAttribute('aSize', new THREE.BufferAttribute(gSizes, 1));
    glitterGeo.setAttribute('aPhase', new THREE.BufferAttribute(gPhases, 1));
    glitterGeo.setAttribute('aSpeed', new THREE.BufferAttribute(gSpeeds, 1));
    glitterGeo.setAttribute('aDrift', new THREE.BufferAttribute(gDrifts, 1));

    const glitterMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: GLITTER_VERTEX_SHADER,
      fragmentShader: GLITTER_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uScaleX: { value: initialScale },
        uPixelRatio: { value: initialPixelRatio },
      },
    });

    const glitterPoints = new THREE.Points(glitterGeo, glitterMat);
    scene.add(glitterPoints);

    const handleResize = () => {
      if (!renderer) return;
      const w = window.innerWidth || 390;
      const h = window.innerHeight || 844;
      const pr = Math.min(window.devicePixelRatio || 1, 2);
      renderer.setPixelRatio(pr);
      renderer.setSize(w, h, false);
      const scale = getWidthScale();
      const aspect = w / Math.max(1, h);
      for (const m of materials) {
        m.uniforms.uScaleX.value = scale;
        m.uniforms.uAspect.value = aspect;
      }
      glitterMat.uniforms.uScaleX.value = scale;
      glitterMat.uniforms.uPixelRatio.value = pr;
    };

    handleResize();
    window.addEventListener('resize', handleResize);

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) {
      renderer.render(scene, camera);
      return () => {
        window.removeEventListener('resize', handleResize);
        geometry.dispose();
        glitterGeo.dispose();
        for (const m of materials) m.dispose();
        glitterMat.dispose();
        renderer?.dispose();
        if (renderer?.domElement.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
      };
    }

    let rafId = 0;
    let startTime = performance.now();
    let pausedAt = 0;

    const renderFrame = (now: number) => {
      const elapsed = (now - startTime) * 0.001;
      for (const m of materials) m.uniforms.uTime.value = elapsed;
      glitterMat.uniforms.uTime.value = elapsed;
      renderer?.render(scene, camera);
      rafId = requestAnimationFrame(renderFrame);
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        cancelAnimationFrame(rafId);
        pausedAt = performance.now();
      } else {
        if (pausedAt) startTime += performance.now() - pausedAt;
        pausedAt = 0;
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    rafId = requestAnimationFrame(renderFrame);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      document.removeEventListener('visibilitychange', handleVisibility);
      geometry.dispose();
      glitterGeo.dispose();
      for (const m of materials) m.dispose();
      glitterMat.dispose();
      renderer?.dispose();
      if (renderer?.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
    />
  );
});
