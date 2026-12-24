'use client';

import { useReducedMotion } from 'motion/react';
import { useEffect, useRef } from 'react';

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

interface ProjectedPoint {
  sx: number;
  sy: number;
  z: number;
  scale: number;
}

interface DrawableSegment {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  zMid: number;
  stroke: string;
  lineWidth: number;
  additive: boolean;
}

interface DrawableGlow {
  sx: number;
  sy: number;
  z: number;
  radius: number;
  alpha: number;
  kind: 'emerald' | 'core';
}

interface SmokedRingSpec {
  /** Radius relative to stage min dimension (half-stage = 0.5) */
  radiusFrac: number;
  /** Plane tilt around X (rad) */
  tiltX: number;
  /** Plane tilt around Z (rad) */
  tiltZ: number;
  /** Gentle precession speed around Y (rad/s) */
  spinSpeed: number;
  /** Specular glint travel speed along the ring (rad/s) */
  glintSpeed: number;
  /** Specular glint starting angle (rad) */
  glintPhase: number;
  /** Smoked-glass band body width (px) */
  bandWidth: number;
  /** Fine rim highlight width (px) */
  rimWidth: number;
  /** Base opacity range (back -> front) */
  minAlpha: number;
  maxAlpha: number;
  /** Segment count */
  segments: number;
  /** True for the flat horizontal equilibrium ring */
  isEquilibrium?: boolean;
}

const LOOP_PERIOD_SEC = 10.0;
// Reduced-motion composed hero frame: 3 luminous arcs locked 120° on equilibrium ring + crisp wave expanding
const STATIC_COMPOSED_U = 0.735;
/**
 * Uniform enlargement of the sphere + orbital assembly so the 3D composition fills the square
 * stage (with the steeper camera elevation below it stays inside the radial mask's sweet spot).
 */
const ASSEMBLY_SCALE = 1.0;

/**
 * 3 architectural smoked-glass orbital bands (no symmetric atom crossings):
 * - Inner inclined glass band closely hugging the obsidian sphere
 * - Flat horizontal equilibrium ring (lights up emerald in Act 3, inside the radial mask sweet spot)
 * - Sweeping outer smoked-glass band reaching ~88-91% of half-stage
 */
const SMOKED_RINGS: readonly SmokedRingSpec[] = [
  {
    radiusFrac: 0.312,
    tiltX: 0.72,
    tiltZ: 0.3,
    spinSpeed: -0.09,
    glintSpeed: 0.42,
    glintPhase: 0.8,
    bandWidth: 2.3,
    rimWidth: 0.9,
    minAlpha: 0.035,
    maxAlpha: 0.22,
    segments: 108,
  },
  {
    radiusFrac: 0.398,
    tiltX: 0.0,
    tiltZ: 0.0,
    spinSpeed: 0.05,
    glintSpeed: -0.34,
    glintPhase: 2.5,
    bandWidth: 2.7,
    rimWidth: 1.0,
    minAlpha: 0.04,
    maxAlpha: 0.25,
    segments: 120,
    isEquilibrium: true,
  },
  {
    radiusFrac: 0.445,
    tiltX: -0.5,
    tiltZ: -0.3,
    spinSpeed: 0.06,
    glintSpeed: 0.28,
    glintPhase: 4.4,
    bandWidth: 1.9,
    rimWidth: 0.8,
    minAlpha: 0.025,
    maxAlpha: 0.16,
    segments: 124,
  },
];

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Raised-cosine (Hann) ease: C1, with zero slope at both ends. */
function raisedCosine(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / Math.max(edge1 - edge0, 1e-6), 0, 1);
  return 0.5 - 0.5 * Math.cos(Math.PI * t);
}

function easeOutCubic(t: number): number {
  const k = clamp(t, 0, 1);
  return 1 - (1 - k) * (1 - k) * (1 - k);
}

/** Shortest angular distance between two angles on a circle, in [0, PI]. */
function angularDistance(a: number, b: number): number {
  const diff = Math.abs(((a - b + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
  return diff;
}

/**
 * Evaluates a point on a 3D circle in the XZ plane, tilted by tiltX around X,
 * tiltZ around Z, then gently precessed around world Y.
 */
function sampleOrbitPoint(
  radius: number,
  angle: number,
  tiltX: number,
  tiltZ: number,
  precessY: number,
): Vec3 {
  const ca = Math.cos(angle);
  const sa = Math.sin(angle);
  const x0 = radius * ca;
  const y0 = 0;
  const z0 = radius * sa;

  // Tilt around X
  const cx = Math.cos(tiltX);
  const sx = Math.sin(tiltX);
  const y1 = y0 * cx - z0 * sx;
  const z1 = y0 * sx + z0 * cx;
  const x1 = x0;

  // Tilt around Z
  const cz = Math.cos(tiltZ);
  const sz = Math.sin(tiltZ);
  const x2 = x1 * cz - y1 * sz;
  const y2 = x1 * sz + y1 * cz;
  const z2 = z1;

  // Gentle precession around world Y
  const cp = Math.cos(precessY);
  const sp = Math.sin(precessY);
  return {
    x: x2 * cp + z2 * sp,
    y: y2,
    z: -x2 * sp + z2 * cp,
  };
}

/** Applies camera yaw (around Y) and pitch (around X), then perspective-projects. */
function projectPoint(
  p: Vec3,
  camPitch: number,
  camYaw: number,
  focalLength: number,
  cx: number,
  cy: number,
): ProjectedPoint {
  const cyaw = Math.cos(camYaw);
  const syaw = Math.sin(camYaw);
  const x1 = p.x * cyaw + p.z * syaw;
  const y1 = p.y;
  const z1 = -p.x * syaw + p.z * cyaw;

  const cpitch = Math.cos(camPitch);
  const spitch = Math.sin(camPitch);
  const x2 = x1;
  const y2 = y1 * cpitch - z1 * spitch;
  const z2 = y1 * spitch + z1 * cpitch;

  const scale = focalLength / Math.max(focalLength - z2, 40);
  return {
    sx: cx + x2 * scale,
    sy: cy + y2 * scale,
    z: z2,
    scale,
  };
}

/** Pre-renders an offscreen radial glow sprite for smooth artifact-free additive bloom. */
function createGlowSprite(size: number, kind: 'emerald' | 'core'): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const gctx = c.getContext('2d');
  if (!gctx) return c;

  const half = size * 0.5;
  const grad = gctx.createRadialGradient(half, half, 0, half, half, half);
  if (kind === 'core') {
    grad.addColorStop(0, 'rgba(240, 253, 248, 1)');
    grad.addColorStop(0.16, 'rgba(134, 239, 172, 0.92)');
    grad.addColorStop(0.38, 'rgba(16, 185, 129, 0.48)');
    grad.addColorStop(0.7, 'rgba(16, 185, 129, 0.11)');
    grad.addColorStop(1, 'rgba(16, 185, 129, 0)');
  } else {
    grad.addColorStop(0, 'rgba(16, 185, 129, 0.44)');
    grad.addColorStop(0.28, 'rgba(16, 185, 129, 0.21)');
    grad.addColorStop(0.62, 'rgba(5, 150, 105, 0.06)');
    grad.addColorStop(1, 'rgba(16, 185, 129, 0)');
  }

  gctx.fillStyle = grad;
  gctx.fillRect(0, 0, size, size);
  return c;
}

export function VaultOrbitCanvas({ className = '' }: { className?: string }) {
  const prefersReducedMotion = useReducedMotion();
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const emeraldSprite = createGlowSprite(192, 'emerald');
    const coreSprite = createGlowSprite(128, 'core');

    let width = container.clientWidth || 520;
    let height = container.clientHeight || 520;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = container.clientWidth || 520;
      height = container.clientHeight || 520;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    };
    resize();

    // Spring-damped pointer-tilt parallax (max ~9 deg)
    const maxTiltRad = (9 * Math.PI) / 180;
    const tilt = {
      targetYaw: 0,
      targetPitch: 0,
      yaw: 0,
      pitch: 0,
      vYaw: 0,
      vPitch: 0,
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const rect = container.getBoundingClientRect();
      const nx = clamp(((e.clientX - rect.left) / Math.max(rect.width, 1) - 0.5) * 2, -1, 1);
      const ny = clamp(((e.clientY - rect.top) / Math.max(rect.height, 1) - 0.5) * 2, -1, 1);
      tilt.targetYaw = nx * maxTiltRad;
      tilt.targetPitch = -ny * maxTiltRad;
    };

    const onPointerLeave = () => {
      tilt.targetYaw = 0;
      tilt.targetPitch = 0;
    };

    container.addEventListener('pointermove', onPointerMove, { passive: true });
    container.addEventListener('pointerleave', onPointerLeave, { passive: true });
    container.addEventListener('pointercancel', onPointerLeave, { passive: true });

    let visible = true;
    let rafId = 0;
    let lastTime = performance.now();
    // Start smoothly in Act 1 as the emerald meridian pulse leaves the core
    let simTime = 0.7;

    const stepTiltSpring = (dt: number) => {
      const stiffness = 46;
      const damping = 12.5;
      const aYaw = (tilt.targetYaw - tilt.yaw) * stiffness - tilt.vYaw * damping;
      const aPitch = (tilt.targetPitch - tilt.pitch) * stiffness - tilt.vPitch * damping;
      tilt.vYaw += aYaw * dt;
      tilt.vPitch += aPitch * dt;
      tilt.yaw += tilt.vYaw * dt;
      tilt.pitch += tilt.vPitch * dt;
    };

    const drawSegments = (segments: DrawableSegment[]) => {
      segments.sort((a, b) => a.zMid - b.zMid);
      ctx.lineCap = 'round';

      let currentAdditive = false;
      ctx.globalCompositeOperation = 'source-over';

      for (let i = 0; i < segments.length; i++) {
        const seg = segments[i];
        if (seg.additive !== currentAdditive) {
          currentAdditive = seg.additive;
          ctx.globalCompositeOperation = currentAdditive ? 'lighter' : 'source-over';
        }
        ctx.strokeStyle = seg.stroke;
        ctx.lineWidth = seg.lineWidth;
        ctx.beginPath();
        ctx.moveTo(seg.x0, seg.y0);
        ctx.lineTo(seg.x1, seg.y1);
        ctx.stroke();
      }
      ctx.globalCompositeOperation = 'source-over';
    };

    const drawGlows = (glows: DrawableGlow[]) => {
      if (glows.length === 0) return;
      glows.sort((a, b) => a.z - b.z);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < glows.length; i++) {
        const g = glows[i];
        if (g.alpha <= 0.005 || g.radius <= 0.5) continue;
        ctx.globalAlpha = clamp(g.alpha, 0, 1);
        const sprite = g.kind === 'core' ? coreSprite : emeraldSprite;
        ctx.drawImage(sprite, g.sx - g.radius, g.sy - g.radius, g.radius * 2, g.radius * 2);
      }
      ctx.restore();
    };

    const drawObsidianCore = (
      cx: number,
      cy: number,
      coreR: number,
      corePulse: number,
      eqShimmer: number,
      camYaw: number,
      camPitch: number,
    ) => {
      // 1. Subtle emerald volumetric halo bleeding softly into #09090B behind the sphere
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const outerHaloR = coreR * (2.45 + corePulse * 0.24 + eqShimmer * 0.16);
      ctx.globalAlpha = 0.2 + corePulse * 0.18 + eqShimmer * 0.1;
      ctx.drawImage(
        emeraldSprite,
        cx - outerHaloR,
        cy - outerHaloR,
        outerHaloR * 2,
        outerHaloR * 2,
      );
      ctx.restore();

      // 2. Deep frosted-obsidian sphere body (cleanly occludes all z < 0 geometry behind it)
      const hlShiftX = -coreR * 0.34 + camYaw * coreR * 0.42;
      const hlShiftY = -coreR * 0.36 - camPitch * coreR * 0.42;
      const bodyGrad = ctx.createRadialGradient(
        cx + hlShiftX,
        cy + hlShiftY,
        coreR * 0.04,
        cx + coreR * 0.05,
        cy + coreR * 0.06,
        coreR * 1.04,
      );
      bodyGrad.addColorStop(0, '#2B303A');
      bodyGrad.addColorStop(0.22, '#1C2028');
      bodyGrad.addColorStop(0.54, '#101217');
      bodyGrad.addColorStop(0.84, '#090A0D');
      bodyGrad.addColorStop(1, '#060709');

      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, coreR, 0, Math.PI * 2);
      ctx.fillStyle = bodyGrad;
      ctx.fill();
      ctx.clip();

      // 3. Soft internal emerald luminescence breathing deep within the obsidian mass
      const innerEmR = coreR * (0.95 + corePulse * 0.22);
      const innerEmGrad = ctx.createRadialGradient(
        cx + coreR * 0.18,
        cy + coreR * 0.22,
        0,
        cx + coreR * 0.1,
        cy + coreR * 0.12,
        innerEmR,
      );
      innerEmGrad.addColorStop(
        0,
        `rgba(16, 185, 129, ${(0.075 + corePulse * 0.18 + eqShimmer * 0.09).toFixed(3)})`,
      );
      innerEmGrad.addColorStop(
        0.52,
        `rgba(16, 185, 129, ${(0.022 + corePulse * 0.065 + eqShimmer * 0.04).toFixed(3)})`,
      );
      innerEmGrad.addColorStop(1, 'rgba(16, 185, 129, 0)');
      ctx.fillStyle = innerEmGrad;
      ctx.fillRect(cx - coreR, cy - coreR, coreR * 2, coreR * 2);

      // 4. Broad frosted upper-left studio specular sheen
      const sheenX = cx - coreR * 0.44 + camYaw * coreR * 0.34;
      const sheenY = cy - coreR * 0.46 - camPitch * coreR * 0.34;
      const sheenGrad = ctx.createRadialGradient(
        sheenX,
        sheenY,
        coreR * 0.02,
        sheenX + coreR * 0.1,
        sheenY + coreR * 0.1,
        coreR * 0.78,
      );
      sheenGrad.addColorStop(0, 'rgba(255, 255, 255, 0.19)');
      sheenGrad.addColorStop(0.28, 'rgba(226, 232, 240, 0.075)');
      sheenGrad.addColorStop(0.62, 'rgba(255, 255, 255, 0.015)');
      sheenGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = sheenGrad;
      ctx.fillRect(cx - coreR, cy - coreR, coreR * 2, coreR * 2);

      // 5. Lower-right subtle bounced emerald edge reflection inside the frosted limb
      const bounceGrad = ctx.createRadialGradient(
        cx + coreR * 0.62,
        cy + coreR * 0.62,
        coreR * 0.04,
        cx + coreR * 0.48,
        cy + coreR * 0.48,
        coreR * 0.68,
      );
      bounceGrad.addColorStop(
        0,
        `rgba(52, 211, 153, ${(0.16 + corePulse * 0.14 + eqShimmer * 0.14).toFixed(3)})`,
      );
      bounceGrad.addColorStop(
        0.48,
        `rgba(16, 185, 129, ${(0.045 + corePulse * 0.05).toFixed(3)})`,
      );
      bounceGrad.addColorStop(1, 'rgba(16, 185, 129, 0)');
      ctx.fillStyle = bounceGrad;
      ctx.fillRect(cx - coreR, cy - coreR, coreR * 2, coreR * 2);

      // 6. Subtle inner dark limb vignette for sculptural spherical weight
      const limbShadow = ctx.createRadialGradient(cx, cy, coreR * 0.68, cx, cy, coreR);
      limbShadow.addColorStop(0, 'rgba(0, 0, 0, 0)');
      limbShadow.addColorStop(0.84, 'rgba(0, 0, 0, 0.18)');
      limbShadow.addColorStop(1, 'rgba(0, 0, 0, 0.42)');
      ctx.fillStyle = limbShadow;
      ctx.fillRect(cx - coreR, cy - coreR, coreR * 2, coreR * 2);

      ctx.restore();

      // 7. Crisp thin Fresnel rim light (frosted silver upper-left, glowing emerald lower-right)
      const rimGrad = ctx.createLinearGradient(
        cx - coreR * 0.88,
        cy - coreR * 0.88,
        cx + coreR * 0.88,
        cy + coreR * 0.88,
      );
      rimGrad.addColorStop(0, 'rgba(255, 255, 255, 0.34)');
      rimGrad.addColorStop(0.24, 'rgba(255, 255, 255, 0.09)');
      rimGrad.addColorStop(0.55, 'rgba(16, 185, 129, 0.05)');
      rimGrad.addColorStop(0.82, `rgba(16, 185, 129, ${(0.18 + eqShimmer * 0.14).toFixed(3)})`);
      rimGrad.addColorStop(
        1,
        `rgba(110, 231, 183, ${(0.34 + corePulse * 0.24 + eqShimmer * 0.2).toFixed(3)})`,
      );

      ctx.strokeStyle = rimGrad;
      ctx.lineWidth = 1.05;
      ctx.beginPath();
      ctx.arc(cx, cy, coreR - 0.5, 0, Math.PI * 2);
      ctx.stroke();
    };

    const renderFrame = (time: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Pure #09090B obsidian backdrop
      ctx.fillStyle = '#09090B';
      ctx.fillRect(0, 0, width, height);

      const stageSize = Math.min(width, height);
      const cx = width * 0.5;
      const cy = height * 0.5;
      const focalLength = stageSize * 2.85;
      const coreR = stageSize * 0.196 * 1.2;

      // Narrative loop progress u in [0, 1)
      const u = prefersReducedMotion ? STATIC_COMPOSED_U : (time % LOOP_PERIOD_SEC) / LOOP_PERIOD_SEC;
      // Loop-periodic phase: every ambient motion below is an integer harmonic of this,
      // so frame(0) and frame(10s) are identical in pose AND angular velocity.
      const loopPhase = prefersReducedMotion ? 2.26 : u * Math.PI * 2;

      // Poised architectural camera elevation + whisper ambient drift + spring pointer tilt
      // Steeper elevation opens the orbits vertically so the composition reads sculptural, not flat
      const basePitch = 0.66 + (prefersReducedMotion ? 0 : Math.sin(loopPhase) * 0.022);
      const baseYaw = prefersReducedMotion ? -0.14 : Math.sin(loopPhase * 2 + 0.9) * 0.05;
      const camPitch = basePitch + (prefersReducedMotion ? 0 : tilt.pitch);
      const camYaw = baseYaw + (prefersReducedMotion ? 0 : tilt.yaw);

      // --- 10s 3-Act Choreography Curves (raised-cosine, C1, seamlessly periodic) ---
      // Every arc is invisible at u = 0 and u = 1, so the loop seam carries no arc at all.
      // Act 1: single emerald pulse emerges from the core along the tilted meridian and fades in (>= 0.8s)
      const emergeT = raisedCosine(0.0, 0.18, u);
      const foldBackT = raisedCosine(0.9, 1.0, u);
      const leadVisibility = raisedCosine(0.0, 0.1, u) * (1 - raisedCosine(0.91, 1.0, u));

      // Siblings fade in fully while still perfectly coincident with the lead pulse (>= 0.8s),
      // and fade out only after they have glided back onto it (>= 0.8s)
      const siblingGain = raisedCosine(0.1, 0.19, u) * (1 - raisedCosine(0.83, 0.92, u));

      // Act 2: the coincident trio splits — phase, inclination and radius glide apart from the shared origin
      const splitT = raisedCosine(0.19, 0.42, u) * (1 - raisedCosine(0.7, 0.83, u));

      // Act 3: 3 arcs glide onto the flat horizontal equilibrium ring & emit 1 harmonic wave
      const eqT = raisedCosine(0.46, 0.62, u) * (1 - raisedCosine(0.68, 0.8, u));

      // Expanding crisp emerald harmonic wave triggered at equilibrium lock
      const waveRaw = clamp((u - 0.6) / 0.2, 0, 1);
      const waveActive = u >= 0.6 && u <= 0.8;
      const waveProgress = easeOutCubic(waveRaw);
      const waveAlpha = waveActive
        ? raisedCosine(0, 0.12, waveRaw) * (1 - raisedCosine(0.35, 1, waveRaw))
        : 0;

      // Equilibrium ring emerald illumination envelope (vivid during Act 3 lock)
      const eqPeak = Math.exp(-Math.pow((u - 0.65) / 0.06, 2));
      const eqShimmer = eqT * (0.58 + 0.42 * eqPeak);

      // Core breathing pulse: heightened at Act 1 birth, Act 3 equilibrium resonance, and fold-back
      const birthPulse = Math.exp(-Math.pow((u - 0.05) / 0.07, 2));
      const foldPulse = Math.exp(-Math.pow((u - 0.955) / 0.06, 2));
      const proofPulse = Math.exp(-Math.pow((u - 0.64) / 0.06, 2)) * 0.8;
      const idleBreath = 0.2 + 0.11 * Math.sin(u * Math.PI * 2);
      const corePulse = clamp(idleBreath + birthPulse * 0.7 + foldPulse * 0.68 + proofPulse, 0, 1.2);

      const backSegs: DrawableSegment[] = [];
      const frontSegs: DrawableSegment[] = [];
      const backGlows: DrawableGlow[] = [];
      const frontGlows: DrawableGlow[] = [];

      // --- A. 3 Delicate Smoked-Glass Orbital Bands with Gliding Specular Highlights ---
      for (let rIdx = 0; rIdx < SMOKED_RINGS.length; rIdx++) {
        const spec = SMOKED_RINGS[rIdx];
        const radius = stageSize * spec.radiusFrac * ASSEMBLY_SCALE;
        const precessY = rIdx * 0.9 + Math.sin(loopPhase + rIdx * 1.3) * spec.spinSpeed * 3.2;
        const glintAngle = spec.glintPhase + loopPhase * Math.sign(spec.glintSpeed);
        const segCount = spec.segments;
        const stepAngle = (Math.PI * 2) / segCount;
        const isEq = Boolean(spec.isEquilibrium);
        const emMix = isEq ? eqShimmer : 0;

        let prevProj = projectPoint(
          sampleOrbitPoint(radius, 0, spec.tiltX, spec.tiltZ, precessY),
          camPitch,
          camYaw,
          focalLength,
          cx,
          cy,
        );

        for (let s = 1; s <= segCount; s++) {
          const angle = s * stepAngle;
          const midAngle = angle - stepAngle * 0.5;
          const p3 = sampleOrbitPoint(radius, angle, spec.tiltX, spec.tiltZ, precessY);
          const currProj = projectPoint(p3, camPitch, camYaw, focalLength, cx, cy);

          const zMid = (prevProj.z + currProj.z) * 0.5;
          // Clearly dimmer in back, crisper in front
          const rawDepth = clamp((zMid / radius + 1) * 0.5, 0, 1);
          const depthCurve = zMid < 0 ? Math.pow(rawDepth, 1.8) * 0.58 : Math.pow(rawDepth, 1.15);

          // Gentle traveling specular highlight gliding slowly along each glass band
          const distToGlint = angularDistance(midAngle, glintAngle);
          const travelingGlint = Math.exp(-Math.pow(distToGlint / 0.32, 2)) * (0.28 + depthCurve * 0.72);

          // Subtle upper-left studio rim glint
          const dx = currProj.sx - prevProj.sx;
          const dy = currProj.sy - prevProj.sy;
          const segLen = Math.hypot(dx, dy) || 1;
          const nx = -dy / segLen;
          const ny = dx / segLen;
          const fresnel = Math.pow(Math.max(0, nx * -0.62 + ny * -0.78), 2.2) * depthCurve;

          // 1. Soft smoked-glass body ribbon (translucent glass thickness)
          const bodyAlpha = clamp(
            lerp(spec.minAlpha * 0.7, spec.maxAlpha * 0.42, depthCurve) + travelingGlint * 0.08,
            0,
            0.22,
          );
          const bodyRed = Math.round(lerp(205, 16, emMix));
          const bodyGreen = Math.round(lerp(214, 185, emMix));
          const bodyBlue = Math.round(lerp(224, 129, emMix));
          const bodySeg: DrawableSegment = {
            x0: prevProj.sx,
            y0: prevProj.sy,
            x1: currProj.sx,
            y1: currProj.sy,
            zMid: zMid - 0.02,
            stroke: `rgba(${bodyRed}, ${bodyGreen}, ${bodyBlue}, ${(bodyAlpha + emMix * 0.12 * (0.35 + depthCurve * 0.65)).toFixed(3)})`,
            lineWidth: spec.bandWidth * (0.78 + depthCurve * 0.34) + emMix * 1.4,
            additive: false,
          };

          // 2. Crisp glass edge + traveling specular gleam
          const rimAlpha = clamp(
            lerp(spec.minAlpha, spec.maxAlpha, depthCurve) + fresnel * 0.1 + travelingGlint * 0.24,
            0,
            0.52,
          );
          const rimRed = Math.round(lerp(244, 110, emMix));
          const rimGreen = Math.round(lerp(247, 231, emMix));
          const rimBlue = Math.round(lerp(250, 183, emMix));
          const rimFinalAlpha = clamp(
            rimAlpha + emMix * (0.28 + depthCurve * 0.48),
            0,
            0.88,
          );

          const rimSeg: DrawableSegment = {
            x0: prevProj.sx,
            y0: prevProj.sy,
            x1: currProj.sx,
            y1: currProj.sy,
            zMid,
            stroke: `rgba(${rimRed}, ${rimGreen}, ${rimBlue}, ${rimFinalAlpha.toFixed(3)})`,
            lineWidth: spec.rimWidth * (0.82 + depthCurve * 0.28) + travelingGlint * 0.45 + emMix * 0.45,
            additive: false,
          };

          if (zMid < 0) {
            backSegs.push(bodySeg, rimSeg);
          } else {
            frontSegs.push(bodySeg, rimSeg);
          }

          // 3. In Act 3, add a luminous additive emerald resonance bloom along the equilibrium ring
          if (isEq && emMix > 0.0005) {
            const eqGlowAlpha = emMix * (0.14 + depthCurve * 0.36);
            const eqGlowSeg: DrawableSegment = {
              x0: prevProj.sx,
              y0: prevProj.sy,
              x1: currProj.sx,
              y1: currProj.sy,
              zMid: zMid + 0.015,
              stroke: `rgba(16, 185, 129, ${clamp(eqGlowAlpha, 0, 0.55).toFixed(3)})`,
              lineWidth: 3.8 * (0.75 + depthCurve * 0.35),
              additive: true,
            };
            if (zMid < 0) {
              backSegs.push(eqGlowSeg);
            } else {
              frontSegs.push(eqGlowSeg);
            }
          }

          prevProj = currProj;
        }
      }

      // --- B. Luminous Emerald Narrative Arcs (1 -> 3 identical 120° arcs -> Equilibrium -> Fold) ---
      if (leadVisibility > 0.0005) {
        const meridianR = stageSize * 0.325 * ASSEMBLY_SCALE;
        const batchR = stageSize * 0.362 * ASSEMBLY_SCALE;
        const eqR = stageSize * 0.398 * ASSEMBLY_SCALE;

        // Smooth radius morph: core -> tilted meridian -> 3-way orbit -> flat equilibrium -> core
        const rAct12 = lerp(coreR * 0.88, lerp(meridianR, batchR, splitT), emergeT);
        const rWithEq = lerp(rAct12, eqR, eqT);
        const arcRadius = lerp(rWithEq, coreR * 0.8, foldBackT);

        // Smooth plane tilt morph: tilted meridian -> gentle inclined 3-way -> flat horizontal equilibrium (0, 0)
        const baseTiltX = lerp(0.84, 0.46, splitT);
        const baseTiltZ = lerp(0.32, 0.16, splitT);
        const arcTiltX = lerp(baseTiltX, 0, eqT);
        const arcTiltZ = lerp(baseTiltZ, 0, eqT);
        const arcPrecess = (prefersReducedMotion ? 0.1 : Math.sin(loopPhase) * 0.16) * (1 - eqT);

        // Continuous forward orbital sweep across the 10s cycle (2 full revolutions)
        const baseOrbitAngle = u * Math.PI * 4.0 + 0.42;

        // Longer, more legible trailing comet ribbons: ~78°–86° in Act 1/2, ~72° balanced in Act 3
        const tailSpan = lerp(1.48, 1.28, eqT) * (0.86 + 0.14 * splitT) * (1 - foldBackT * 0.42);
        const tailSteps = 34;

        const arcCount = 3;
        // While coincident the three ribbons overlap additively; share the brightness so the
        // single pulse keeps constant luminance as its two siblings fade in on top of it.
        const overlapShare = 1 / (1 + 2 * siblingGain * (1 - splitT));
        // k = 0 stays on the shared orbit; k = 1, 2 glide onto their own inclined orbits
        const siblingOrbitSign = [0, 1, -1];
        const siblingRadiusMul = [1, 1.07, 0.93];

        for (let k = 0; k < arcCount; k++) {
          const phaseOffset = k * ((Math.PI * 2) / 3) * splitT;
          const headAngle = baseOrbitAngle + phaseOffset;
          const arcGain = k === 0 ? 1 : siblingGain;
          const arcAlphaMaster = leadVisibility * arcGain * overlapShare;
          if (arcAlphaMaster <= 0.0005) continue;

          // Inclination + radius interpolate from the shared meridian origin (splitT = 0)
          const spread = splitT * (1 - eqT);
          const kTiltX = arcTiltX + siblingOrbitSign[k] * 0.3 * spread;
          const kTiltZ = arcTiltZ - siblingOrbitSign[k] * 0.34 * spread;
          const kRadius = arcRadius * lerp(1, siblingRadiusMul[k], spread);
          if (arcAlphaMaster <= 0.005) continue;

          let prevP = projectPoint(
            sampleOrbitPoint(kRadius, headAngle - tailSpan, kTiltX, kTiltZ, arcPrecess),
            camPitch,
            camYaw,
            focalLength,
            cx,
            cy,
          );

          for (let tStep = 1; tStep <= tailSteps; tStep++) {
            const frac = tStep / tailSteps; // 0 = fine tail tip, 1 = luminous head
            const a = headAngle - tailSpan * (1 - frac);
            const currP = projectPoint(
              sampleOrbitPoint(kRadius, a, kTiltX, kTiltZ, arcPrecess),
              camPitch,
              camYaw,
              focalLength,
              cx,
              cy,
            );

            const zMid = (prevP.z + currP.z) * 0.5;
            const depthFactor =
              zMid < 0
                ? clamp((zMid / Math.max(kRadius, 1) + 1) * 0.5, 0.14, 0.55)
                : clamp((zMid / Math.max(kRadius, 1) + 1) * 0.5, 0.48, 1);

            const tailCurve = Math.pow(frac, 1.45);

            // 1. Wide soft outer emerald aura along the comet ribbon
            const auraAlpha = tailCurve * arcAlphaMaster * (0.14 + depthFactor * 0.28);
            const auraSeg: DrawableSegment = {
              x0: prevP.sx,
              y0: prevP.sy,
              x1: currP.sx,
              y1: currP.sy,
              zMid: zMid - 0.02,
              stroke: `rgba(16, 185, 129, ${clamp(auraAlpha, 0, 0.52).toFixed(3)})`,
              lineWidth: (2.2 + tailCurve * 4.4) * (0.8 + depthFactor * 0.28),
              additive: true,
            };

            // 2. Vibrant emerald ribbon body
            const ribbonAlpha = tailCurve * arcAlphaMaster * (0.4 + depthFactor * 0.58);
            const ribbonSeg: DrawableSegment = {
              x0: prevP.sx,
              y0: prevP.sy,
              x1: currP.sx,
              y1: currP.sy,
              zMid,
              stroke: `rgba(34, 211, 153, ${clamp(ribbonAlpha, 0, 0.96).toFixed(3)})`,
              lineWidth: (1.05 + tailCurve * 2.15) * (0.82 + depthFactor * 0.26),
              additive: true,
            };

            // 3. Razor-bright mint-white inner filament leading into the head
            const filamentAlpha = Math.pow(frac, 2.5) * arcAlphaMaster * (0.48 + depthFactor * 0.52);
            const filamentSeg: DrawableSegment = {
              x0: prevP.sx,
              y0: prevP.sy,
              x1: currP.sx,
              y1: currP.sy,
              zMid: zMid + 0.015,
              stroke: `rgba(220, 252, 231, ${clamp(filamentAlpha, 0, 0.98).toFixed(3)})`,
              lineWidth: 0.8 + tailCurve * 1.05,
              additive: true,
            };

            if (zMid < 0) {
              backSegs.push(auraSeg, ribbonSeg);
              backSegs.push(filamentSeg);
            } else {
              frontSegs.push(auraSeg, ribbonSeg);
              frontSegs.push(filamentSeg);
            }

            prevP = currP;
          }

          // Brighter luminous comet head + soft emerald halo (depth-sorted)
          const headDepthFactor =
            prevP.z < 0
              ? clamp((prevP.z / Math.max(kRadius, 1) + 1) * 0.5, 0.2, 0.6)
              : clamp((prevP.z / Math.max(kRadius, 1) + 1) * 0.5, 0.55, 1);
          const glowRadius = stageSize * (0.048 + eqT * 0.008) * ASSEMBLY_SCALE * prevP.scale;
          const headGlow: DrawableGlow = {
            sx: prevP.sx,
            sy: prevP.sy,
            z: prevP.z,
            radius: glowRadius,
            alpha: arcAlphaMaster * (0.68 + headDepthFactor * 0.32),
            kind: 'core',
          };
          const haloGlow: DrawableGlow = {
            sx: prevP.sx,
            sy: prevP.sy,
            z: prevP.z - 0.1,
            radius: glowRadius * 2.5,
            alpha: arcAlphaMaster * (0.34 + headDepthFactor * 0.32),
            kind: 'emerald',
          };

          if (prevP.z < 0) {
            backGlows.push(haloGlow, headGlow);
          } else {
            frontGlows.push(haloGlow, headGlow);
          }
        }
      }

      // --- C. Act 3 Crisp Expanding Emerald Harmonic Wave ---
      if (waveAlpha > 0.004) {
        const eqR = stageSize * 0.398 * ASSEMBLY_SCALE;
        const waveR = lerp(eqR, stageSize * 0.486 * ASSEMBLY_SCALE, waveProgress);
        const waveSegs = 112;
        const stepA = (Math.PI * 2) / waveSegs;

        let prevW = projectPoint(
          sampleOrbitPoint(waveR, 0, 0, 0, 0),
          camPitch,
          camYaw,
          focalLength,
          cx,
          cy,
        );

        for (let s = 1; s <= waveSegs; s++) {
          const currW = projectPoint(
            sampleOrbitPoint(waveR, s * stepA, 0, 0, 0),
            camPitch,
            camYaw,
            focalLength,
            cx,
            cy,
          );
          const zMid = (prevW.z + currW.z) * 0.5;
          const depthFactor = zMid < 0 ? 0.38 : clamp((zMid / Math.max(waveR, 1) + 1) * 0.5, 0.52, 1);

          // Soft emerald bloom behind the harmonic crest
          const bloomSeg: DrawableSegment = {
            x0: prevW.sx,
            y0: prevW.sy,
            x1: currW.sx,
            y1: currW.sy,
            zMid,
            stroke: `rgba(16, 185, 129, ${(waveAlpha * 0.42 * depthFactor).toFixed(3)})`,
            lineWidth: 5.2 * (1 - waveProgress * 0.42),
            additive: true,
          };

          // Crisp razor-sharp emerald-mint harmonic wavefront
          const crispSeg: DrawableSegment = {
            x0: prevW.sx,
            y0: prevW.sy,
            x1: currW.sx,
            y1: currW.sy,
            zMid: zMid + 0.015,
            stroke: `rgba(209, 250, 229, ${(waveAlpha * 0.94 * depthFactor).toFixed(3)})`,
            lineWidth: 1.35 * (1 - waveProgress * 0.28),
            additive: true,
          };

          if (zMid < 0) {
            backSegs.push(bloomSeg, crispSeg);
          } else {
            frontSegs.push(bloomSeg, crispSeg);
          }
          prevW = currW;
        }
      }

      // --- Painter's Order Composite: Back Geometry -> Obsidian Core -> Front Geometry ---
      drawSegments(backSegs);
      drawGlows(backGlows);
      drawObsidianCore(cx, cy, coreR, corePulse, eqShimmer, camYaw, camPitch);
      drawSegments(frontSegs);
      drawGlows(frontGlows);
    };

    const resizeObserver = new ResizeObserver(() => {
      resize();
      if (prefersReducedMotion || !visible) {
        renderFrame(simTime);
      }
    });
    resizeObserver.observe(container);

    const tick = (now: number) => {
      if (!visible || prefersReducedMotion) {
        rafId = 0;
        return;
      }
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      simTime += dt;
      stepTiltSpring(dt);
      renderFrame(simTime);
      rafId = requestAnimationFrame(tick);
    };

    const startLoop = () => {
      if (prefersReducedMotion) {
        renderFrame(simTime);
        return;
      }
      if (!rafId && visible) {
        lastTime = performance.now();
        rafId = requestAnimationFrame(tick);
      }
    };

    const stopLoop = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    let observer: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        (entries) => {
          visible = Boolean(entries[0]?.isIntersecting);
          if (visible) {
            startLoop();
          } else {
            stopLoop();
          }
        },
        { threshold: 0.02 },
      );
      observer.observe(container);
    }

    // Immediate crisp initial frame (zero layout shift)
    renderFrame(simTime);
    if (!prefersReducedMotion) {
      startLoop();
    }

    return () => {
      stopLoop();
      observer?.disconnect();
      resizeObserver.disconnect();
      container.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('pointerleave', onPointerLeave);
      container.removeEventListener('pointercancel', onPointerLeave);
    };
  }, [prefersReducedMotion]);

  return (
    <div
      ref={containerRef}
      className={`relative overflow-hidden ${className}`}
      aria-hidden="true"
      role="presentation"
    >
      <canvas ref={canvasRef} className="block h-full w-full" aria-hidden="true" role="presentation" />
    </div>
  );
}
