'use client';

import { useReducedMotion } from 'motion/react';
import { useEffect, useRef } from 'react';

interface WaveStrand {
  index: number;
  /** Normalized rest depth 0..1 (back to front) */
  depth: number;
  /** Raw incoming baseline offset (-1..1) */
  rawBaseOffset: number;
  /** Verified uniform lane offset (-1..1), evenly stratified */
  verifiedBaseOffset: number;
  /** Raw incoming wave harmonics */
  amp1: number;
  freq1: number;
  speed1: number;
  phase1: number;
  amp2: number;
  freq2: number;
  speed2: number;
  phase2: number;
  /** Stroke thickness (px) */
  lineWidth: number;
  /** Base slate opacity on incoming left side (0.18..0.45) */
  slateAlpha: number;
  /** Emerald opacity on verified right side */
  emeraldAlpha: number;
  /** Use deeper #0E9F6E vs luminous #10B981 */
  deepEmerald: boolean;
  /** Deterministic node positions along verified side */
  nodePhase: number;
  nodeSpeed: number;
  hasSecondNode: boolean;
}

const WAVE_COUNT = 13;
const VEIL_PERIOD_SEC = 10.6;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / Math.max(edge1 - edge0, 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Softly bounds a coordinate inside [minY, maxY] without hard flat clipping. */
function softClampY(y: number, minY: number, maxY: number): number {
  const mid = (minY + maxY) * 0.5;
  const halfSpan = Math.max(4, (maxY - minY) * 0.5);
  const rel = (y - mid) / halfSpan;
  if (Math.abs(rel) <= 0.78) return y;
  const excess = Math.abs(rel) - 0.78;
  const compressed = 0.78 + 0.22 * Math.tanh(excess / 0.22);
  return mid + Math.sign(rel) * compressed * halfSpan;
}

function createStrands(): WaveStrand[] {
  const strands: WaveStrand[] = [];
  // Deterministic non-uniform ordering for raw incoming side so waves gently braid & overlap
  const rawOrder = [6, 1, 10, 3, 12, 0, 8, 4, 11, 2, 7, 9, 5];

  for (let i = 0; i < WAVE_COUNT; i++) {
    const t = i / (WAVE_COUNT - 1); // 0..1
    const depth = (i % 5) / 4; // layered depth feel
    const verifiedBaseOffset = (t - 0.5) * 1.48; // cleanly stratified lanes
    const rawSlot = rawOrder[i] / (WAVE_COUNT - 1);
    const rawBaseOffset = (rawSlot - 0.5) * 1.72 + Math.sin(i * 2.17) * 0.12;

    strands.push({
      index: i,
      depth,
      rawBaseOffset,
      verifiedBaseOffset,
      amp1: 11 + ((i * 7) % 11) * 1.55,
      freq1: 0.0085 + ((i * 5) % 9) * 0.00095,
      speed1: 0.58 + ((i * 3) % 7) * 0.085,
      phase1: i * 0.91 + 0.4,
      amp2: 4.5 + ((i * 11) % 7) * 1.1,
      freq2: 0.017 + ((i * 4) % 6) * 0.0018,
      speed2: 0.92 + ((i * 5) % 6) * 0.11,
      phase2: i * 1.73 + 1.1,
      lineWidth: i % 4 === 1 ? 1.25 : i % 3 === 0 ? 1.05 : 0.88,
      slateAlpha: 0.19 + depth * 0.23, // 0.19 .. 0.42
      emeraldAlpha: 0.24 + depth * 0.34, // 0.24 .. 0.58
      deepEmerald: i % 3 === 0,
      nodePhase: (i * 0.271) % 1,
      nodeSpeed: 0.038 + (i % 4) * 0.006,
      hasSecondNode: i % 2 === 0,
    });
  }
  return strands;
}

export function VaultFieldCanvas({ className = '' }: { className?: string }) {
  const prefersReducedMotion = useReducedMotion();
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const strands = createStrands();

    let width = container.clientWidth || 640;
    let height = container.clientHeight || 260;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = container.clientWidth || 640;
      height = container.clientHeight || 260;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    };
    resize();

    // Spring-damped pointer state
    const pointer = {
      targetX: width * 0.5,
      targetY: height * 0.42,
      x: width * 0.5,
      y: height * 0.42,
      vx: 0,
      vy: 0,
      targetStrength: 0,
      strength: 0,
      vStrength: 0,
    };

    const onPointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      const lx = e.clientX - rect.left;
      const ly = e.clientY - rect.top;
      pointer.targetX = lx;
      pointer.targetY = ly;
      if (pointer.strength < 0.01) {
        pointer.x = lx;
        pointer.y = ly;
        pointer.vx = 0;
        pointer.vy = 0;
      }
      pointer.targetStrength = 1;
    };

    const onPointerLeave = () => {
      pointer.targetStrength = 0;
    };

    container.addEventListener('pointermove', onPointerMove, { passive: true });
    container.addEventListener('pointerleave', onPointerLeave, { passive: true });
    container.addEventListener('pointercancel', onPointerLeave, { passive: true });

    let visible = true;
    let rafId = 0;
    let lastTime = performance.now();
    // Start at a poised composition where veil sits near 48%
    let simTime = 1.15;

    // Reusable sample arrays to avoid per-frame allocations
    let sampleXs: number[] = [];
    let sampleYs: number[] = [];

    const stepSpring = (dt: number) => {
      const posStiff = 95;
      const posDamp = 17.5;
      const ax = (pointer.targetX - pointer.x) * posStiff - pointer.vx * posDamp;
      const ay = (pointer.targetY - pointer.y) * posStiff - pointer.vy * posDamp;
      pointer.vx += ax * dt;
      pointer.vy += ay * dt;
      pointer.x += pointer.vx * dt;
      pointer.y += pointer.vy * dt;

      const strStiff = pointer.targetStrength > pointer.strength ? 62 : 28;
      const strDamp = pointer.targetStrength > pointer.strength ? 14 : 10.5;
      const aStr =
        (pointer.targetStrength - pointer.strength) * strStiff - pointer.vStrength * strDamp;
      pointer.vStrength += aStr * dt;
      pointer.strength = clamp(pointer.strength + pointer.vStrength * dt, 0, 1.15);
    };

    const evaluateWaveY = (
      strand: WaveStrand,
      x: number,
      time: number,
      veilX: number,
      bandHalf: number,
      centerY: number,
      halfHeight: number,
      topBound: number,
      bottomBound: number,
      scaleY: number,
      pointerStrength: number,
    ): number => {
      const verify = smoothstep(veilX - bandHalf, veilX + bandHalf, x);

      // Left of veil: calm varied phase/amplitude/frequency ripples gliding left -> right
      const rawWave =
        Math.sin(x * strand.freq1 - time * strand.speed1 + strand.phase1) * strand.amp1 +
        Math.sin(x * strand.freq2 - time * strand.speed2 + strand.phase2) * strand.amp2;
      const rawY = centerY + strand.rawBaseOffset * halfHeight * 0.72 + rawWave * scaleY;

      // Right of veil: razor-calm, uniform-amplitude emerald-kissed harmonic lines
      const uniformWave =
        Math.sin(x * 0.0115 - time * 0.78 + strand.index * 0.085) * (4.2 * scaleY);
      const verifiedY =
        centerY + strand.verifiedBaseOffset * halfHeight * 0.64 + uniformWave;

      let y = lerp(rawY, verifiedY, verify);

      // Subtle spring-damped pointer parting / ripple
      if (pointerStrength > 0.003) {
        const dx = x - pointer.x;
        const dy = y - pointer.y;
        const rx = 118;
        const ry = 72;
        const normDistSq = (dx * dx) / (rx * rx) + (dy * dy) / (ry * ry);
        if (normDistSq < 4.5) {
          const gauss = Math.exp(-normDistSq * 1.45);
          const partDir = dy === 0 ? (strand.index % 2 === 0 ? 1 : -1) : Math.tanh(dy / 22);
          const ripple = Math.sin(Math.hypot(dx, dy) * 0.075 - time * 3.4) * 2.4;
          const dampenVerified = lerp(1, 0.55, verify);
          y += (partDir * 14.5 + ripple) * gauss * pointerStrength * dampenVerified * scaleY;
        }
      }

      return softClampY(y, topBound, bottomBound);
    };

    const drawEmeraldNode = (x: number, y: number, radius: number, alpha: number) => {
      if (alpha <= 0.01) return;
      // Soft halo
      const haloR = radius * 5.2;
      const halo = ctx.createRadialGradient(x, y, 0, x, y, haloR);
      halo.addColorStop(0, `rgba(16, 185, 129, ${(alpha * 0.42).toFixed(3)})`);
      halo.addColorStop(0.45, `rgba(16, 185, 129, ${(alpha * 0.14).toFixed(3)})`);
      halo.addColorStop(1, 'rgba(16, 185, 129, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(x, y, haloR, 0, Math.PI * 2);
      ctx.fill();

      // Crisp inner emerald vertex dot
      ctx.fillStyle = `rgba(14, 159, 110, ${(alpha * 0.94).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();

      // Tiny specular core highlight
      ctx.fillStyle = `rgba(236, 253, 245, ${(alpha * 0.85).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(x - radius * 0.22, y - radius * 0.22, radius * 0.42, 0, Math.PI * 2);
      ctx.fill();
    };

    const renderFrame = (time: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // 1. Clean matte #F7F8F7 surface
      ctx.fillStyle = '#F7F8F7';
      ctx.fillRect(0, 0, width, height);

      const captionReserve = width < 520 ? 74 : 52;
      const safeBottom = height - captionReserve;
      const topBound = 18;
      const bottomBound = Math.max(topBound + 40, safeBottom - 12);
      const centerY = (topBound + bottomBound) * 0.5;
      const halfHeight = (bottomBound - topBound) * 0.5;
      const scaleY = clamp(halfHeight / 92, 0.68, 1.08);

      // 2. Verification veil sweep position (sinusoidal 35%..65%, period ~10.6s)
      const veilPhase = prefersReducedMotion
        ? 0.02
        : Math.sin((time * Math.PI * 2) / VEIL_PERIOD_SEC);
      const veilNorm = 0.5 + 0.145 * veilPhase; // 0.355 .. 0.645
      const veilX = width * veilNorm;
      const bandHalf = clamp(width * 0.095, 42, 76);
      const veilBreath = prefersReducedMotion ? 1 : 0.88 + 0.12 * Math.sin(time * 1.45 + 0.6);

      // Soft feathered horizontal emerald shimmer behind hairlines & waves
      const shimmerLeft = Math.max(0, veilX - bandHalf * 1.15);
      const shimmerRight = Math.min(width, veilX + bandHalf * 1.45);
      const veilVGrad = ctx.createLinearGradient(0, 4, 0, safeBottom + 4);
      veilVGrad.addColorStop(0, 'rgba(16, 185, 129, 0)');
      veilVGrad.addColorStop(0.16, `rgba(16, 185, 129, ${(0.075 * veilBreath).toFixed(4)})`);
      veilVGrad.addColorStop(0.82, `rgba(16, 185, 129, ${(0.065 * veilBreath).toFixed(4)})`);
      veilVGrad.addColorStop(1, 'rgba(16, 185, 129, 0)');

      ctx.save();
      const shimmerH = ctx.createLinearGradient(shimmerLeft, 0, shimmerRight, 0);
      const veilStop = clamp(
        (veilX - shimmerLeft) / Math.max(shimmerRight - shimmerLeft, 1),
        0.1,
        0.9,
      );
      shimmerH.addColorStop(0, 'rgba(16, 185, 129, 0)');
      shimmerH.addColorStop(
        Math.max(0, veilStop - 0.18),
        `rgba(16, 185, 129, ${(0.022 * veilBreath).toFixed(4)})`,
      );
      shimmerH.addColorStop(veilStop, `rgba(16, 185, 129, ${(0.095 * veilBreath).toFixed(4)})`);
      shimmerH.addColorStop(
        Math.min(1, veilStop + 0.22),
        `rgba(16, 185, 129, ${(0.032 * veilBreath).toFixed(4)})`,
      );
      shimmerH.addColorStop(1, 'rgba(16, 185, 129, 0)');

      ctx.fillStyle = shimmerH;
      ctx.fillRect(
        shimmerLeft,
        topBound - 6,
        shimmerRight - shimmerLeft,
        bottomBound - topBound + 18,
      );

      // Soft vertical fade at top & bottom of shimmer into the matte #F7F8F7 surface
      const topMask = ctx.createLinearGradient(0, 0, 0, topBound + 18);
      topMask.addColorStop(0, 'rgba(247, 248, 247, 0.96)');
      topMask.addColorStop(1, 'rgba(247, 248, 247, 0)');
      ctx.fillStyle = topMask;
      ctx.fillRect(shimmerLeft, 0, shimmerRight - shimmerLeft, topBound + 18);

      const botMask = ctx.createLinearGradient(0, bottomBound - 6, 0, safeBottom + 6);
      botMask.addColorStop(0, 'rgba(247, 248, 247, 0)');
      botMask.addColorStop(1, 'rgba(247, 248, 247, 0.99)');
      ctx.fillStyle = botMask;
      ctx.fillRect(
        shimmerLeft,
        bottomBound - 6,
        shimmerRight - shimmerLeft,
        safeBottom - bottomBound + 14,
      );
      ctx.restore();

      // 3. Whisper-soft architectural VERTICAL hairlines only (no grid boxes)
      const hairlineGrad = ctx.createLinearGradient(0, 0, 0, safeBottom + 6);
      hairlineGrad.addColorStop(0, 'rgba(9, 9, 11, 0)');
      hairlineGrad.addColorStop(0.14, 'rgba(9, 9, 11, 0.032)');
      hairlineGrad.addColorStop(0.76, 'rgba(9, 9, 11, 0.028)');
      hairlineGrad.addColorStop(1, 'rgba(9, 9, 11, 0)');

      ctx.strokeStyle = hairlineGrad;
      ctx.lineWidth = 1;
      const colSpacing = width < 480 ? 44 : 56;
      const firstCol = (width % colSpacing) * 0.5 || colSpacing * 0.5;
      ctx.beginPath();
      for (let gx = firstCol; gx < width - 8; gx += colSpacing) {
        const px = Math.round(gx) + 0.5;
        ctx.moveTo(px, 0);
        ctx.lineTo(px, safeBottom + 6);
      }
      ctx.stroke();

      // 4. Draw 13 overlapping spline ribbons / luminous data waves
      const stepX = width < 480 ? 3 : 3.5;
      const sampleCount = Math.ceil(width / stepX) + 1;
      if (sampleXs.length !== sampleCount) {
        sampleXs = new Array(sampleCount);
        sampleYs = new Array(sampleCount);
      }

      const activePointerStrength = prefersReducedMotion ? 0 : pointer.strength;
      const edgeFadeFrac = clamp(46 / Math.max(width, 1), 0.06, 0.14);
      const rightFadeStart = 1 - edgeFadeFrac;
      const vLeftStop = clamp((veilX - bandHalf) / Math.max(width, 1), edgeFadeFrac + 0.002, rightFadeStart - 0.012);
      const vMidStop = clamp(veilX / Math.max(width, 1), vLeftStop + 0.004, rightFadeStart - 0.006);
      const vRightStop = clamp((veilX + bandHalf) / Math.max(width, 1), vMidStop + 0.004, rightFadeStart - 0.002);

      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      for (let s = 0; s < strands.length; s++) {
        const strand = strands[s];

        for (let i = 0; i < sampleCount; i++) {
          const x = i === sampleCount - 1 ? width : i * stepX;
          sampleXs[i] = x;
          sampleYs[i] = evaluateWaveY(
            strand,
            x,
            time,
            veilX,
            bandHalf,
            centerY,
            halfHeight,
            topBound,
            bottomBound,
            scaleY,
            activePointerStrength,
          );
        }

        // Build smooth quadratic midpoint spline path
        ctx.beginPath();
        ctx.moveTo(sampleXs[0], sampleYs[0]);
        for (let i = 1; i < sampleCount - 1; i++) {
          const midX = (sampleXs[i] + sampleXs[i + 1]) * 0.5;
          const midY = (sampleYs[i] + sampleYs[i + 1]) * 0.5;
          ctx.quadraticCurveTo(sampleXs[i], sampleYs[i], midX, midY);
        }
        ctx.lineTo(sampleXs[sampleCount - 1], sampleYs[sampleCount - 1]);

        // Horizontal gradient: soft left fade -> charcoal/slate -> emerald veil highlight -> refined emerald -> soft right fade
        const emR = strand.deepEmerald ? 14 : 16;
        const emG = strand.deepEmerald ? 159 : 185;
        const emB = strand.deepEmerald ? 110 : 129;

        const strokeGrad = ctx.createLinearGradient(0, 0, width, 0);
        strokeGrad.addColorStop(0, 'rgba(24, 28, 36, 0)');
        strokeGrad.addColorStop(edgeFadeFrac, `rgba(24, 28, 36, ${strand.slateAlpha.toFixed(3)})`);
        strokeGrad.addColorStop(vLeftStop, `rgba(24, 28, 36, ${strand.slateAlpha.toFixed(3)})`);
        strokeGrad.addColorStop(
          vMidStop,
          `rgba(16, 185, 129, ${Math.min(0.72, strand.emeraldAlpha * 1.18).toFixed(3)})`,
        );
        strokeGrad.addColorStop(
          vRightStop,
          `rgba(${emR}, ${emG}, ${emB}, ${strand.emeraldAlpha.toFixed(3)})`,
        );
        strokeGrad.addColorStop(
          1 - edgeFadeFrac,
          `rgba(${emR}, ${emG}, ${emB}, ${(strand.emeraldAlpha * 0.92).toFixed(3)})`,
        );
        strokeGrad.addColorStop(1, `rgba(${emR}, ${emG}, ${emB}, 0)`);

        // Whisper-soft emerald luminous underlay on select front strands
        if (strand.depth > 0.72) {
          ctx.strokeStyle = strokeGrad;
          ctx.lineWidth = strand.lineWidth + 2.2;
          ctx.globalAlpha = 0.14;
          ctx.stroke();
          ctx.globalAlpha = 1;
        }

        ctx.strokeStyle = strokeGrad;
        ctx.lineWidth = strand.lineWidth;
        ctx.stroke();

        // Delicate optical pinpoint where each wave crosses the verification veil
        const veilY = evaluateWaveY(
          strand,
          veilX,
          time,
          veilX,
          bandHalf,
          centerY,
          halfHeight,
          topBound,
          bottomBound,
          scaleY,
          activePointerStrength,
        );
        drawEmeraldNode(veilX, veilY, 1.15 + strand.depth * 0.35, 0.34 * veilBreath);

        // Crisp glowing vertex dots gliding on the verified right side
        const verifiedStart = veilX + bandHalf * 0.45;
        const verifiedEnd = width - Math.max(24, width * edgeFadeFrac * 0.85);
        const verifiedSpan = verifiedEnd - verifiedStart;

        if (verifiedSpan > 28) {
          const nodeCount = strand.hasSecondNode ? 2 : 1;
          for (let n = 0; n < nodeCount; n++) {
            const rawProgress =
              (strand.nodePhase + n * 0.52 + (prefersReducedMotion ? 0 : time * strand.nodeSpeed)) %
              1;
            const nx = verifiedStart + rawProgress * verifiedSpan;
            const edgeVis =
              smoothstep(0, 0.14, rawProgress) * (1 - smoothstep(0.84, 1, rawProgress));
            const verifyVis = smoothstep(veilX, veilX + bandHalf * 0.85, nx);
            const nodeAlpha = edgeVis * verifyVis * (0.55 + strand.depth * 0.4);
            if (nodeAlpha > 0.02) {
              const ny = evaluateWaveY(
                strand,
                nx,
                time,
                veilX,
                bandHalf,
                centerY,
                halfHeight,
                topBound,
                bottomBound,
                scaleY,
                activePointerStrength,
              );
              drawEmeraldNode(nx, ny, 1.45 + strand.depth * 0.55, nodeAlpha);
            }
          }
        }
      }

      // 5. Razor-sharp emerald verification veil hairline (~1px)
      const veilLineX = Math.round(veilX) + 0.5;
      const lineGrad = ctx.createLinearGradient(0, topBound - 10, 0, safeBottom + 2);
      lineGrad.addColorStop(0, 'rgba(16, 185, 129, 0)');
      lineGrad.addColorStop(0.14, `rgba(16, 185, 129, ${(0.58 * veilBreath).toFixed(3)})`);
      lineGrad.addColorStop(0.5, `rgba(16, 185, 129, ${(0.82 * veilBreath).toFixed(3)})`);
      lineGrad.addColorStop(0.84, `rgba(16, 185, 129, ${(0.52 * veilBreath).toFixed(3)})`);
      lineGrad.addColorStop(1, 'rgba(16, 185, 129, 0)');

      // Whisper halo around razor hairline
      ctx.strokeStyle = veilVGrad;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(veilLineX, topBound - 10);
      ctx.lineTo(veilLineX, safeBottom + 2);
      ctx.stroke();

      // 1px razor hairline
      ctx.strokeStyle = lineGrad;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(veilLineX, topBound - 10);
      ctx.lineTo(veilLineX, safeBottom + 2);
      ctx.stroke();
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
      stepSpring(dt);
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

    // Immediate crisp initial frame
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
    >
      <canvas ref={canvasRef} className="block h-full w-full" />
    </div>
  );
}
