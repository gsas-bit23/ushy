'use client';

import { useReducedMotion } from 'motion/react';
import { useEffect, useRef } from 'react';

interface SecurityToken {
  kind: 'disc' | 'bar';
  nx: number;
  ny: number;
  z: number; // 0.35 .. 1.0 depth layer
  radius: number; // for disc: radius; for bar: half-width
  barHeight: number;
  slices: number;
  baseAngle: number;
  tilt: number; // squash ratio for 3D foreshortening
  phase: number;
  driftSpeed: number;
  driftAmpX: number;
  driftAmpY: number;
  emeraldRim: boolean;
  pushSign: number; // +1 toward pointer, -1 subtle counter-parallax
}

function createTokens(): SecurityToken[] {
  const count = 22;
  const tokens: SecurityToken[] = [];
  // Golden-ratio Halton-like deterministic spread so tokens fill the field harmoniously
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    const col = i % 6;
    const row = Math.floor(i / 6);
    const jitterX = Math.sin(i * 12.9898) * 0.055;
    const jitterY = Math.cos(i * 78.233) * 0.08;
    const nx = Math.min(0.93, Math.max(0.07, (col + 0.5) / 6 + jitterX));
    const ny = Math.min(0.86, Math.max(0.14, (row + 0.5) / 4 + jitterY));
    const z = 0.42 + ((i * 37) % 100) / 170; // 0.42 .. 1.0
    const isBar = i % 3 === 1;
    tokens.push({
      kind: isBar ? 'bar' : 'disc',
      nx,
      ny,
      z,
      radius: isBar ? 20 + z * 14 : 13 + z * 13,
      barHeight: 11 + z * 7,
      slices: Math.round(6 + z * 4), // 6..10 stacked extrusion slices
      baseAngle: ((i * 53) % 360) * (Math.PI / 180) * 0.35 - 0.55,
      tilt: 0.62 + (i % 4) * 0.07,
      phase: t * Math.PI * 2 * 2.3,
      driftSpeed: 0.35 + (i % 5) * 0.09,
      driftAmpX: 4 + z * 5,
      driftAmpY: 3 + z * 4,
      emeraldRim: i % 4 === 0,
      pushSign: i % 5 === 0 ? -0.65 : 1,
    });
  }
  return tokens.sort((a, b) => a.z - b.z);
}

function drawRoundedBar(
  ctx: CanvasRenderingContext2D,
  halfW: number,
  halfH: number,
  corner: number,
) {
  const r = Math.min(corner, halfW, halfH);
  ctx.beginPath();
  ctx.moveTo(-halfW + r, -halfH);
  ctx.lineTo(halfW - r, -halfH);
  ctx.quadraticCurveTo(halfW, -halfH, halfW, -halfH + r);
  ctx.lineTo(halfW, halfH - r);
  ctx.quadraticCurveTo(halfW, halfH, halfW - r, halfH);
  ctx.lineTo(-halfW + r, halfH);
  ctx.quadraticCurveTo(-halfW, halfH, -halfW, halfH - r);
  ctx.lineTo(-halfW, -halfH + r);
  ctx.quadraticCurveTo(-halfW, -halfH, -halfW + r, -halfH);
  ctx.closePath();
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

    const tokens = createTokens();
    let width = container.clientWidth || 600;
    let height = container.clientHeight || 260;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = container.clientWidth || 600;
      height = container.clientHeight || 260;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    };
    resize();

    const resizeObserver = new ResizeObserver(() => {
      resize();
      if (prefersReducedMotion) {
        renderFrame(0);
      }
    });
    resizeObserver.observe(container);

    // Smooth pointer state (normalized -1..1 from center)
    const pointer = {
      targetX: 0,
      targetY: 0,
      x: 0,
      y: 0,
      px: -999,
      py: -999,
      active: false,
    };

    const onPointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      const lx = e.clientX - rect.left;
      const ly = e.clientY - rect.top;
      pointer.px = lx;
      pointer.py = ly;
      pointer.targetX = ((lx / Math.max(rect.width, 1)) - 0.5) * 2;
      pointer.targetY = ((ly / Math.max(rect.height, 1)) - 0.5) * 2;
      pointer.active = true;
    };

    const onPointerLeave = () => {
      pointer.targetX = 0;
      pointer.targetY = 0;
      pointer.active = false;
    };

    container.addEventListener('pointermove', onPointerMove, { passive: true });
    container.addEventListener('pointerleave', onPointerLeave, { passive: true });

    let visible = true;
    let rafId = 0;
    let startTime = performance.now();

    const renderFrame = (elapsedSec: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      // Subtle architectural micro-grid on canvas surface
      ctx.strokeStyle = 'rgba(9, 9, 11, 0.035)';
      ctx.lineWidth = 1;
      const gridStep = 44;
      ctx.beginPath();
      for (let gx = gridStep; gx < width; gx += gridStep) {
        ctx.moveTo(gx + 0.5, 0);
        ctx.lineTo(gx + 0.5, height);
      }
      for (let gy = gridStep; gy < height; gy += gridStep) {
        ctx.moveTo(0, gy + 0.5);
        ctx.lineTo(width, gy + 0.5);
      }
      ctx.stroke();

      // Smooth pointer interpolation
      pointer.x += (pointer.targetX - pointer.x) * 0.08;
      pointer.y += (pointer.targetY - pointer.y) * 0.08;

      const scaleFactor = Math.min(1, Math.max(0.72, width / 560));

      for (const tok of tokens) {
        const driftX = prefersReducedMotion
          ? 0
          : Math.cos(elapsedSec * tok.driftSpeed + tok.phase) * tok.driftAmpX;
        const driftY = prefersReducedMotion
          ? 0
          : Math.sin(elapsedSec * tok.driftSpeed * 0.85 + tok.phase) * tok.driftAmpY;

        let cx = tok.nx * width + driftX + pointer.x * 16 * tok.z * tok.pushSign;
        let cy = tok.ny * height + driftY + pointer.y * 12 * tok.z * tok.pushSign;

        // Subtle local pointer repulsion/attraction for tactile depth
        let localTiltX = pointer.x * 0.9;
        let localTiltY = pointer.y * 0.9;
        if (pointer.active && !prefersReducedMotion) {
          const dx = cx - pointer.px;
          const dy = cy - pointer.py;
          const dist = Math.hypot(dx, dy);
          const influence = Math.max(0, 1 - dist / 180);
          if (influence > 0 && dist > 0.001) {
            const push = influence * influence * 14 * tok.z * tok.pushSign;
            cx += (dx / dist) * push;
            cy += (dy / dist) * push;
            localTiltX += (dx / dist) * influence * 0.85;
            localTiltY += (dy / dist) * influence * 0.85;
          }
        }

        const r = tok.radius * scaleFactor;
        const bh = tok.barHeight * scaleFactor;
        const rot =
          tok.baseAngle +
          (prefersReducedMotion ? 0 : Math.sin(elapsedSec * 0.38 + tok.phase) * 0.08) +
          localTiltX * 0.14;
        const squashY = Math.min(0.88, Math.max(0.45, tok.tilt + localTiltY * 0.09));

        // Extrusion direction vector (gives stacked-coin 3D thickness)
        const extrudeStepX = (-1.05 - localTiltX * 0.55) * tok.z * scaleFactor;
        const extrudeStepY = (1.55 - localTiltY * 0.45) * tok.z * scaleFactor;

        // Keep every extruded token (incl. stacked slices + ground shadow) inside the
        // canvas and clear of the caption strip along the bottom edge, even at
        // drift + pointer-parallax extremes. Clamp instead of clipping.
        const shapeHalfW = tok.kind === 'bar' ? r : r;
        const shapeHalfH = (tok.kind === 'bar' ? bh * 0.56 : r) * squashY;
        const extX = extrudeStepX * (tok.slices + 2);
        const extY = Math.max(0, extrudeStepY) * (tok.slices + 2.5);
        const boundX = Math.abs(Math.cos(rot)) * shapeHalfW + Math.abs(Math.sin(rot)) * shapeHalfH + 6;
        const boundTop = Math.abs(Math.sin(rot)) * shapeHalfW + Math.abs(Math.cos(rot)) * shapeHalfH + 8;
        const boundBottom = boundTop + extY;
        const boundLeft = boundX + Math.max(0, -extX);
        const boundRight = boundX + Math.max(0, extX);
        const captionReserve = width < 520 ? 74 : 50; // caption strip (py-3 + 11px text) + breathing room
        const minCx = boundLeft;
        const maxCx = width - boundRight;
        const minCy = boundTop;
        const maxCy = height - captionReserve - boundBottom;
        cx = maxCx > minCx ? Math.min(maxCx, Math.max(minCx, cx)) : width / 2;
        cy = maxCy > minCy ? Math.min(maxCy, Math.max(minCy, cy)) : (minCy + Math.max(minCy, height - captionReserve)) / 2;

        ctx.save();
        ctx.translate(cx, cy);

        // Soft cast ground shadow beneath bottom slice
        const bottomX = extrudeStepX * (tok.slices + 2);
        const bottomY = extrudeStepY * (tok.slices + 2.5);
        ctx.save();
        ctx.translate(bottomX, bottomY);
        ctx.rotate(rot);
        ctx.scale(1, squashY);
        ctx.fillStyle = `rgba(9, 9, 11, ${0.06 + tok.z * 0.06})`;
        if (tok.kind === 'disc') {
          ctx.beginPath();
          ctx.arc(0, 0, r * 1.04, 0, Math.PI * 2);
          ctx.fill();
        } else {
          drawRoundedBar(ctx, r * 1.03, bh * 0.56, 5 * scaleFactor);
          ctx.fill();
        }
        ctx.restore();

        // Multi-slice 2D extrusion stack (bottom to top)
        for (let s = tok.slices; s >= 0; s--) {
          const sx = extrudeStepX * s;
          const sy = extrudeStepY * s;
          const isTop = s === 0;
          const depthRatio = 1 - s / Math.max(tok.slices, 1);

          ctx.save();
          ctx.translate(sx, sy);
          ctx.rotate(rot);
          ctx.scale(1, squashY);

          if (tok.kind === 'disc') {
            ctx.beginPath();
            ctx.arc(0, 0, r, 0, Math.PI * 2);
          } else {
            drawRoundedBar(ctx, r, bh * 0.5, 4.5 * scaleFactor);
          }

          if (!isTop) {
            // Side extrusion edge with brushed titanium/obsidian shading
            const shade = Math.round(18 + depthRatio * 26);
            ctx.fillStyle = `rgb(${shade}, ${shade + 2}, ${shade + 5})`;
            ctx.fill();

            if (tok.emeraldRim && s === 1) {
              ctx.strokeStyle = 'rgba(16, 185, 129, 0.52)';
              ctx.lineWidth = 1.1;
              ctx.stroke();
            } else if (s === Math.floor(tok.slices / 2)) {
              // Subtle machined horizontal chamfer seam
              ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
              ctx.lineWidth = 0.8;
              ctx.stroke();
            }
          } else {
            // Top face gradient: matte obsidian with understated directional sheen
            const grad = ctx.createLinearGradient(-r, -r, r, r);
            grad.addColorStop(0, '#262930');
            grad.addColorStop(0.45, '#14161A');
            grad.addColorStop(1, '#0B0C0F');
            ctx.fillStyle = grad;
            ctx.fill();

            // Precision outer rim stroke
            ctx.strokeStyle = tok.emeraldRim
              ? 'rgba(16, 185, 129, 0.72)'
              : 'rgba(255, 255, 255, 0.16)';
            ctx.lineWidth = tok.emeraldRim ? 1.25 : 0.95;
            ctx.stroke();

            // Subtle architectural surface engraving on top face
            if (tok.kind === 'disc') {
              ctx.beginPath();
              ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2);
              ctx.strokeStyle = tok.emeraldRim
                ? 'rgba(16, 185, 129, 0.25)'
                : 'rgba(255, 255, 255, 0.07)';
              ctx.lineWidth = 0.85;
              ctx.stroke();

              // Diagonal folded-pocket slash nod
              ctx.beginPath();
              ctx.moveTo(-r * 0.12, -r * 0.56);
              ctx.lineTo(r * 0.42, -r * 0.02);
              ctx.strokeStyle = tok.emeraldRim
                ? 'rgba(16, 185, 129, 0.48)'
                : 'rgba(255, 255, 255, 0.14)';
              ctx.lineWidth = 1.1;
              ctx.stroke();
            } else {
              // Precision milled slot on bar face
              ctx.beginPath();
              ctx.moveTo(-r * 0.55, 0);
              ctx.lineTo(r * 0.55, 0);
              ctx.strokeStyle = tok.emeraldRim
                ? 'rgba(16, 185, 129, 0.42)'
                : 'rgba(255, 255, 255, 0.11)';
              ctx.lineWidth = 1;
              ctx.stroke();
            }
          }

          ctx.restore();
        }

        ctx.restore();
      }
    };

    const tick = (now: number) => {
      if (!visible || prefersReducedMotion) {
        rafId = 0;
        return;
      }
      renderFrame((now - startTime) / 1000);
      rafId = requestAnimationFrame(tick);
    };

    const startLoop = () => {
      if (prefersReducedMotion) {
        renderFrame(0);
        return;
      }
      if (!rafId && visible) {
        startTime = performance.now();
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
        { threshold: 0.05 },
      );
      observer.observe(container);
    }

    // Draw initial frame immediately and begin animation if allowed
    renderFrame(0);
    if (!prefersReducedMotion) {
      startLoop();
    }

    return () => {
      stopLoop();
      observer?.disconnect();
      resizeObserver.disconnect();
      container.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('pointerleave', onPointerLeave);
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
