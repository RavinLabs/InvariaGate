import React, { useEffect, useRef } from 'react';

interface Strand {
  sourceIdx: number;
  gateYOffset: number;
  endYRatio: number;
  cp1XRatio: number;
  cp1YOffset: number;
  cp2XRatio: number;
  cp2YOffset: number;
  hueMix: number; // 0 = emerald, 0.5 = cyan, 1 = blue
  alpha: number;
  speed: number;
  phase: number;
  pulseCount: number;
  isFlagged: boolean; // A small fraction represent blocked/escalated pulses caught at the gate
}

interface HashCell {
  x: number;
  y: number;
  char: string;
  alpha: number;
  speed: number;
  phase: number;
  tone: number;
}

interface GateRipple {
  y: number;
  r: number;
  alpha: number;
  color: string;
}

const NODE_META = [
  { label: 'QUERY', mix: 0.08 },
  { label: 'RULES', mix: 0.48 },
  { label: 'STATE', mix: 0.9 },
];

const STREAM_CHARS = '01010101010110010110abcdef';

/**
 * Uniquely engineered InvariaGate optical verification canvas:
 * - Keeps the silky edge-to-edge 60fps fanned fiber stream aesthetic
 * - Adds a translucent vertical "Invariant Gate" meridian with a live calibration sweep
 * - Incoming streams enter 3 geometric diamond terminals (QUERY / RULES / STATE),
 *   hit the Gate barrier producing crisp checksum ripples, and exit as stabilized
 *   emerald/cyan/blue verified fibers into a subtle right-edge SHA-256 hex field
 * - Subtle pointer-reactive deflection makes the fiber plane feel physically alive
 */
export const HeroFiberCanvas: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let rafId = 0;
    let pointerX = 0.7;
    let pointerY = 0.5;
    let pointerActive = false;

    const strands: Strand[] = [];
    const perNode = 22;
    for (let s = 0; s < 3; s++) {
      for (let i = 0; i < perNode; i++) {
        const frac = i / Math.max(perNode - 1, 1);
        const spread = (frac - 0.5) * 2;
        strands.push({
          sourceIdx: s,
          gateYOffset: spread * (34 + Math.random() * 28),
          endYRatio: 0.05 + ((s * 0.28 + frac * 0.56 + (Math.random() - 0.5) * 0.12) % 0.9),
          cp1XRatio: 0.2 + Math.random() * 0.22,
          cp1YOffset: spread * (62 + Math.random() * 96),
          cp2XRatio: 0.52 + Math.random() * 0.28,
          cp2YOffset: spread * (85 + Math.random() * 125),
          hueMix:
            s === 0
              ? Math.random() * 0.32
              : s === 1
                ? 0.32 + Math.random() * 0.36
                : 0.68 + Math.random() * 0.32,
          alpha: 0.13 + Math.random() * 0.23,
          speed: 0.12 + Math.random() * 0.16,
          phase: Math.random(),
          pulseCount: 1 + (i % 2),
          isFlagged: i % 9 === 0,
        });
      }
    }

    let hashCells: HashCell[] = [];
    const ripples: GateRipple[] = [];
    let lastRippleTime = 0;

    const buildHashField = () => {
      hashCells = [];
      const colStart = width * 0.72;
      const stepX = 16;
      const stepY = 18;
      for (let x = colStart; x < width + 10; x += stepX) {
        const edgeRatio = (x - colStart) / Math.max(width - colStart, 1);
        for (let y = 14; y < height; y += stepY) {
          // Dense, clearly readable binary/hex matrix columns fading softly near colStart
          if (Math.random() > 0.58 + edgeRatio * 0.34) continue;
          hashCells.push({
            x,
            y,
            char: Math.random() > 0.25 ? (Math.random() > 0.5 ? '1' : '0') : STREAM_CHARS[Math.floor(Math.random() * STREAM_CHARS.length)],
            alpha: (0.16 + Math.random() * 0.26) * (0.4 + edgeRatio * 0.85),
            speed: 0.9 + Math.random() * 1.9,
            phase: Math.random() * Math.PI * 2,
            tone: Math.random(),
          });
        }
      }
    };

    const resize = () => {
      const parent = canvas.parentElement;
      width = parent ? parent.clientWidth : window.innerWidth;
      height = parent ? parent.clientHeight : 680;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      buildHashField();
    };

    const onPointer = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        pointerX = (e.clientX - rect.left) / rect.width;
        pointerY = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
        pointerActive = true;
      }
    };

    const onPointerLeave = () => {
      pointerActive = false;
    };

    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', onPointer, { passive: true });
    window.addEventListener('pointerleave', onPointerLeave);

    const colorFromMix = (mix: number, alpha: number, isLight: boolean) => {
      let r: number;
      let g: number;
      let b: number;
      if (isLight) {
        // High-contrast deep jewel palette for light mode: #047857 -> #0e7490 -> #1d4ed8
        if (mix < 0.5) {
          const k = mix * 2;
          r = Math.round(4 + (14 - 4) * k);
          g = Math.round(120 + (116 - 120) * k);
          b = Math.round(87 + (144 - 87) * k);
        } else {
          const k = (mix - 0.5) * 2;
          r = Math.round(14 + (29 - 14) * k);
          g = Math.round(116 + (78 - 116) * k);
          b = Math.round(144 + (216 - 144) * k);
        }
      } else if (mix < 0.5) {
        const k = mix * 2;
        r = Math.round(16 + (34 - 16) * k);
        g = Math.round(185 + (211 - 185) * k);
        b = Math.round(129 + (238 - 129) * k);
      } else {
        const k = (mix - 0.5) * 2;
        r = Math.round(34 + (59 - 34) * k);
        g = Math.round(211 + (130 - 211) * k);
        b = Math.round(238 + (246 - 238) * k);
      }
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    };

    const cubicPoint = (
      t: number,
      p0x: number,
      p0y: number,
      p1x: number,
      p1y: number,
      p2x: number,
      p2y: number,
      p3x: number,
      p3y: number
    ) => {
      const u = 1 - t;
      const tt = t * t;
      const uu = u * u;
      return {
        x: uu * u * p0x + 3 * uu * t * p1x + 3 * u * tt * p2x + tt * t * p3x,
        y: uu * u * p0y + 3 * uu * t * p1y + 3 * u * tt * p2y + tt * t * p3y,
      };
    };

    const drawDiamond = (cx: number, cy: number, radius: number) => {
      ctx.beginPath();
      ctx.moveTo(cx, cy - radius);
      ctx.lineTo(cx + radius, cy);
      ctx.lineTo(cx, cy + radius);
      ctx.lineTo(cx - radius, cy);
      ctx.closePath();
    };

    const start = performance.now();

    const draw = (now: number) => {
      const t = (now - start) / 1000;
      const isLight = document.documentElement.classList.contains('light');
      ctx.clearRect(0, 0, width, height);

      const isMobile = width < 768;
      const originX = isMobile ? width * 0.14 : width * 0.5;
      const gateX = isMobile ? width * 0.56 : width * 0.72;
      const nodeYs = [height * 0.27, height * 0.5, height * 0.73];
      const pointerDrift = (pointerY - 0.5) * 26;

      // 1. Subtle right-side atmospheric depth wash
      const edgeGrad = ctx.createLinearGradient(width * 0.54, 0, width, 0);
      edgeGrad.addColorStop(0, isLight ? 'rgba(243, 246, 251, 0)' : 'rgba(6, 8, 13, 0)');
      edgeGrad.addColorStop(0.5, isLight ? 'rgba(4, 120, 87, 0.045)' : 'rgba(16, 185, 129, 0.045)');
      edgeGrad.addColorStop(1, isLight ? 'rgba(29, 78, 216, 0.09)' : 'rgba(59, 130, 246, 0.11)');
      ctx.fillStyle = edgeGrad;
      ctx.fillRect(width * 0.54, 0, width * 0.46, height);

      // 2. Clearly visible Binary & Hex Number Matrix along the right edge
      ctx.font = '600 11px "JetBrains Mono", ui-monospace, monospace';
      for (let i = 0; i < hashCells.length; i++) {
        const cell = hashCells[i];
        const wave = Math.sin(t * cell.speed + cell.phase);
        const flicker = 0.5 + 0.5 * wave;
        const sparkle = wave > 0.92 ? 0.28 : 0;
        const cellAlpha = isLight
          ? Math.min(0.78, cell.alpha * 1.15 * flicker + sparkle * 0.7)
          : Math.min(0.88, cell.alpha * flicker + sparkle);
        ctx.fillStyle = colorFromMix(cell.tone, cellAlpha, isLight);
        ctx.fillText(cell.char, cell.x, cell.y);
        if (Math.random() < 0.008) {
          cell.char = Math.random() > 0.25 ? (Math.random() > 0.5 ? '1' : '0') : STREAM_CHARS[Math.floor(Math.random() * STREAM_CHARS.length)];
        }
      }

      // 3. Crisp incoming binary/hex data lines into the 3 diamond terminals
      if (!isMobile) {
        const feedStr = '10110010100101101001011010100110';
        for (let s = 0; s < 3; s++) {
          const ny = nodeYs[s];
          const fGrad = ctx.createLinearGradient(originX - 210, ny, originX - 14, ny);
          fGrad.addColorStop(0, isLight ? 'rgba(4,120,87,0)' : 'rgba(16,185,129,0)');
          fGrad.addColorStop(0.55, colorFromMix(NODE_META[s].mix, isLight ? 0.55 : 0.36, isLight));
          fGrad.addColorStop(1, colorFromMix(NODE_META[s].mix, isLight ? 0.92 : 0.85, isLight));
          ctx.fillStyle = fGrad;
          ctx.font = '600 10.5px "JetBrains Mono", ui-monospace, monospace';
          const offset = Math.floor(t * 9 + s * 7) % feedStr.length;
          const rotated = feedStr.slice(offset) + feedStr.slice(0, offset);
          ctx.fillText(rotated, originX - 208, ny + 3.5);
        }
      }

      // 4. Fanned optical Bézier fiber strands passing through the Invariant Gate
      const spanW = width - originX;
      for (let i = 0; i < strands.length; i++) {
        const st = strands[i];
        const sy = nodeYs[st.sourceIdx];
        const ey = st.endYRatio * height + pointerDrift * 0.42;

        const midY = (sy + ey) * 0.5;
        const pInfluence =
          pointerActive && pointerX > 0.4
            ? Math.max(0, 1 - Math.abs(pointerY * height - midY) / 140) * 14
            : 0;

        const cp1x = originX + spanW * st.cp1XRatio;
        const cp1y =
          sy +
          st.cp1YOffset * 0.55 +
          Math.sin(t * 0.62 + st.phase * 6) * 13 +
          pointerDrift * 0.22 -
          pInfluence * 0.5;
        const cp2x = originX + spanW * st.cp2XRatio;
        const cp2y = ey - st.cp2YOffset * 0.34 + Math.cos(t * 0.48 + st.phase * 5) * 16 + pInfluence;
        const ex = width + 8;

        ctx.beginPath();
        ctx.moveTo(originX, sy);
        ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, ex, ey);
        const strandAlpha = (isLight ? st.alpha * 1.45 : st.alpha) + pInfluence * 0.012;
        ctx.strokeStyle = colorFromMix(st.hueMix, Math.min(0.68, strandAlpha), isLight);
        ctx.lineWidth = pInfluence > 3 ? 1.25 : isLight ? 0.95 : 0.85;
        ctx.stroke();

        // Traveling photons along every strand
        for (let p = 0; p < st.pulseCount; p++) {
          const u = (t * st.speed + st.phase + p * 0.52) % 1;
          const pt = cubicPoint(u, originX, sy, cp1x, cp1y, cp2x, cp2y, ex, ey);
          const fade = Math.sin(u * Math.PI);

          const nearGate = Math.abs(pt.x - gateX) < 6;
          if (nearGate && st.isFlagged && now - lastRippleTime > 520) {
            ripples.push({
              y: pt.y,
              r: 2,
              alpha: isLight ? 0.8 : 0.72,
              color:
                Math.random() > 0.45
                  ? isLight
                    ? 'rgba(4, 120, 87,'
                    : 'rgba(52, 211, 153,'
                  : isLight
                    ? 'rgba(180, 83, 9,'
                    : 'rgba(251, 191, 36,',
            });
            lastRippleTime = now;
          }

          ctx.beginPath();
          const dotSize = nearGate ? 2.9 : 1.45 + fade * 0.95;
          ctx.arc(pt.x, pt.y, dotSize, 0, Math.PI * 2);
          if (isLight) {
            ctx.fillStyle =
              st.isFlagged && pt.x < gateX
                ? `rgba(180, 83, 9, ${0.5 + fade * 0.48})`
                : colorFromMix(st.hueMix, 0.45 + fade * 0.52, true);
          } else {
            ctx.fillStyle =
              st.isFlagged && pt.x < gateX
                ? `rgba(253, 224, 71, ${0.32 + fade * 0.65})`
                : `rgba(236, 253, 245, ${0.22 + fade * 0.72})`;
          }
          ctx.fill();
        }
      }

      // 5. Unique "INVARIANT GATE" translucent vertical meridian & calibration ticks
      const gateGrad = ctx.createLinearGradient(gateX, 0, gateX, height);
      if (isLight) {
        gateGrad.addColorStop(0, 'rgba(4, 120, 87, 0)');
        gateGrad.addColorStop(0.25, 'rgba(4, 120, 87, 0.48)');
        gateGrad.addColorStop(0.5, 'rgba(14, 116, 144, 0.68)');
        gateGrad.addColorStop(0.75, 'rgba(29, 78, 216, 0.48)');
        gateGrad.addColorStop(1, 'rgba(29, 78, 216, 0)');
      } else {
        gateGrad.addColorStop(0, 'rgba(52, 211, 153, 0)');
        gateGrad.addColorStop(0.25, 'rgba(52, 211, 153, 0.34)');
        gateGrad.addColorStop(0.5, 'rgba(34, 211, 238, 0.5)');
        gateGrad.addColorStop(0.75, 'rgba(59, 130, 246, 0.34)');
        gateGrad.addColorStop(1, 'rgba(59, 130, 246, 0)');
      }

      ctx.beginPath();
      ctx.moveTo(gateX, 0);
      ctx.lineTo(gateX, height);
      ctx.strokeStyle = gateGrad;
      ctx.lineWidth = isLight ? 1.4 : 1.25;
      ctx.stroke();

      // Delicate oscilloscope-style tick marks along the meridian
      ctx.strokeStyle = isLight ? 'rgba(15, 23, 42, 0.28)' : 'rgba(226, 232, 240, 0.14)';
      ctx.lineWidth = 1;
      for (let y = 28; y < height - 20; y += 36) {
        const len = y % 108 === 28 ? 8 : 4;
        ctx.beginPath();
        ctx.moveTo(gateX - len, y);
        ctx.lineTo(gateX + len, y);
        ctx.stroke();
      }

      // Vertical laser sweep gliding smoothly along the Gate meridian
      const sweepY = ((t * 0.16) % 1) * height;
      const sweepGlow = ctx.createRadialGradient(gateX, sweepY, 0, gateX, sweepY, 72);
      sweepGlow.addColorStop(0, isLight ? 'rgba(4, 120, 87, 0.36)' : 'rgba(52, 211, 153, 0.52)');
      sweepGlow.addColorStop(0.35, isLight ? 'rgba(14, 116, 144, 0.14)' : 'rgba(34, 211, 238, 0.16)');
      sweepGlow.addColorStop(1, isLight ? 'rgba(14, 116, 144, 0)' : 'rgba(34, 211, 238, 0)');
      ctx.fillStyle = sweepGlow;
      ctx.beginPath();
      ctx.arc(gateX, sweepY, 72, 0, Math.PI * 2);
      ctx.fill();

      // Subtle Gate meridian label near top
      ctx.font = '700 9px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillStyle = isLight ? 'rgba(4, 120, 87, 0.85)' : 'rgba(167, 243, 208, 0.55)';
      ctx.textAlign = 'center';
      ctx.fillText('INVARIANT GATE', gateX, 96);
      ctx.textAlign = 'left';

      // Expanding checksum ripples where photons cross the Gate
      for (let i = ripples.length - 1; i >= 0; i--) {
        const rp = ripples[i];
        rp.r += 0.55;
        rp.alpha -= 0.015;
        if (rp.alpha <= 0) {
          ripples.splice(i, 1);
          continue;
        }
        ctx.beginPath();
        ctx.arc(gateX, rp.y, rp.r, 0, Math.PI * 2);
        ctx.strokeStyle = `${rp.color} ${rp.alpha})`;
        ctx.lineWidth = isLight ? 1.25 : 1;
        ctx.stroke();
      }

      // 6. Three geometric diamond anchor terminals (distinct from circular dots)
      for (let s = 0; s < 3; s++) {
        const ny = nodeYs[s];
        const meta = NODE_META[s];
        const pulse = 1 + Math.sin(t * 2.0 + s * 1.4) * 0.1;

        const glow = ctx.createRadialGradient(originX, ny, 0, originX, ny, 40 * pulse);
        glow.addColorStop(0, colorFromMix(meta.mix, isLight ? 0.36 : 0.72, isLight));
        glow.addColorStop(0.32, colorFromMix(meta.mix, isLight ? 0.16 : 0.3, isLight));
        glow.addColorStop(1, colorFromMix(meta.mix, 0, isLight));
        ctx.beginPath();
        ctx.arc(originX, ny, 40 * pulse, 0, Math.PI * 2);
        ctx.fillStyle = glow;
        ctx.fill();

        // Outer translucent rotated diamond ring
        drawDiamond(originX, ny, 13 * pulse);
        ctx.strokeStyle = colorFromMix(meta.mix, isLight ? 0.88 : 0.65, isLight);
        ctx.lineWidth = isLight ? 1.35 : 1.1;
        ctx.stroke();

        // Crisp glowing inner diamond core
        drawDiamond(originX, ny, 5.2);
        ctx.fillStyle = isLight ? colorFromMix(meta.mix, 0.96, true) : '#f8fafc';
        ctx.fill();

        // Micro mono terminal label directly below diamond
        if (!isMobile) {
          ctx.font = '700 8.5px "JetBrains Mono", ui-monospace, monospace';
          ctx.fillStyle = colorFromMix(meta.mix, isLight ? 0.95 : 0.78, isLight);
          ctx.textAlign = 'center';
          ctx.fillText(meta.label, originX, ny + 28);
          ctx.textAlign = 'left';
        }
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointer);
      window.removeEventListener('pointerleave', onPointerLeave);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full"
    />
  );
};
