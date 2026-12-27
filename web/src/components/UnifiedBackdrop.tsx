import React, { useEffect, useRef } from 'react';
import { motion, useScroll, useTransform } from 'motion/react';
import * as THREE from 'three';

interface UnifiedBackdropProps {
  routeKey: string;
}

/**
 * Refined, unified obsidian ambient backdrop across the entire application.
 * Calm, architectural liquid-glass lighting with ultra-subtle Three.js depth particles
 * that smoothly modulate opacity with scroll—no distracting sci-fi wireframes.
 */
export const UnifiedBackdrop: React.FC<UnifiedBackdropProps> = ({ routeKey }) => {
  const canvasHostRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll();

  const auraOpacity = useTransform(scrollYProgress, [0, 0.4, 0.8, 1], [0.82, 0.52, 0.65, 0.42]);
  const auraY = useTransform(scrollYProgress, [0, 1], ['0%', '12%']);

  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'low-power',
      });
    } catch {
      return;
    }

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      50,
      window.innerWidth / Math.max(window.innerHeight, 1),
      0.1,
      100
    );
    camera.position.set(0, 0, 14);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setClearColor(0x000000, 0);
    host.appendChild(renderer.domElement);

    // Restrained, fine architectural star/dust depth field
    const count = 180;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const palette = [
      new THREE.Color('#94a3b8'),
      new THREE.Color('#cbd5e1'),
      new THREE.Color('#34d399'),
      new THREE.Color('#60a5fa'),
    ];

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      positions[i3] = (Math.random() - 0.5) * 32;
      positions[i3 + 1] = (Math.random() - 0.5) * 20;
      positions[i3 + 2] = (Math.random() - 0.5) * 14 - 4;

      const c = palette[i % 8 === 0 ? 2 : i % 10 === 0 ? 3 : i % 2];
      colors[i3] = c.r;
      colors[i3 + 1] = c.g;
      colors[i3 + 2] = c.b;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.PointsMaterial({
      size: 0.045,
      vertexColors: true,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const points = new THREE.Points(geo, mat);
    scene.add(points);

    let pointerX = 0;
    let pointerY = 0;
    let rafId = 0;

    const onPointer = (e: PointerEvent) => {
      pointerX = (e.clientX / Math.max(window.innerWidth, 1) - 0.5) * 2;
      pointerY = (e.clientY / Math.max(window.innerHeight, 1) - 0.5) * 2;
    };

    const onResize = () => {
      if (!renderer) return;
      camera.aspect = window.innerWidth / Math.max(window.innerHeight, 1);
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    };

    window.addEventListener('pointermove', onPointer, { passive: true });
    window.addEventListener('resize', onResize);

    const clock = new THREE.Clock();
    const animate = () => {
      const t = clock.getElapsedTime();
      points.rotation.y = t * 0.009 + pointerX * 0.02;
      points.rotation.x = t * 0.004 + pointerY * 0.015;
      renderer?.render(scene, camera);
      rafId = requestAnimationFrame(animate);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onPointer);
      window.removeEventListener('resize', onResize);
      geo.dispose();
      mat.dispose();
      renderer?.dispose();
      if (renderer?.domElement && renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement);
      }
    };
  }, []);

  const shift =
    routeKey === '/architecture'
      ? { a: 'left-[2%] top-[6%]', b: 'right-[-6%] top-[30%]' }
      : routeKey === '/docs'
        ? { a: 'right-[14%] top-[-8%]', b: 'left-[-8%] bottom-[12%]' }
        : routeKey === '/pricing'
          ? { a: 'left-[18%] top-[4%]', b: 'right-[-6%] bottom-[8%]' }
          : routeKey === '/faq'
            ? { a: 'right-[-6%] top-[6%]', b: 'left-[6%] top-[38%]' }
            : { a: 'left-[-8%] top-[-12%]', b: 'right-[-8%] top-[16%]' };

  return (
    <div
      className="ig-backdrop pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#06080D]"
      aria-hidden="true"
    >
      {/* Subtle architectural gradient vignette */}
      <div
        className="ig-backdrop-vignette absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 80% 55% at 50% -10%, rgba(30, 41, 59, 0.42) 0%, rgba(6, 8, 13, 0.96) 68%, #06080d 100%)',
        }}
      />

      {/* Restrained liquid-glass ambient light pools */}
      <motion.div
        style={{ opacity: auraOpacity, y: auraY }}
        className="absolute inset-0 transition-all duration-1000"
      >
        <div
          className={`absolute h-[54vw] max-h-[680px] w-[54vw] max-w-[680px] rounded-full blur-[140px] transition-all duration-1000 ${shift.a}`}
          style={{
            background:
              'radial-gradient(circle, rgba(16, 185, 129, 0.14) 0%, rgba(6, 182, 212, 0.06) 46%, transparent 72%)',
          }}
        />
        <div
          className={`absolute h-[50vw] max-h-[640px] w-[50vw] max-w-[640px] rounded-full blur-[145px] transition-all duration-1000 ${shift.b}`}
          style={{
            background:
              'radial-gradient(circle, rgba(59, 130, 246, 0.13) 0%, rgba(99, 102, 241, 0.04) 48%, transparent 74%)',
          }}
        />
      </motion.div>

      {/* Subtle architectural hairline grid fading cleanly toward edges */}
      <div
        className="absolute inset-0 opacity-[0.045]"
        style={{
          backgroundImage:
            'linear-gradient(rgba(255,255,255,0.6) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.6) 1px, transparent 1px)',
          backgroundSize: '64px 64px',
          maskImage: 'radial-gradient(ellipse 70% 60% at 50% 30%, #000 10%, transparent 80%)',
          WebkitMaskImage: 'radial-gradient(ellipse 70% 60% at 50% 30%, #000 10%, transparent 80%)',
        }}
      />

      {/* Quiet Three.js depth dust */}
      <div ref={canvasHostRef} className="absolute inset-0 opacity-75" />

      {/* Bottom smooth fade */}
      <div
        className="absolute inset-x-0 bottom-0 h-44"
        style={{ background: 'linear-gradient(to top, rgba(6, 8, 13, 0.9), transparent)' }}
      />
    </div>
  );
};
