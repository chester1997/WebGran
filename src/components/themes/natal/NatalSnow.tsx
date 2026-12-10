"use client";

import { useEffect, useRef } from "react";

/** Neve caindo na tela inicial do tema Natal. Para quando a aba some e respeita "reduzir movimento". */
export function NatalSnow() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current;
    const ctx = cv?.getContext("2d");
    if (!cv || !ctx || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let w = 0;
    let h = 0;
    const resize = () => {
      w = cv.clientWidth;
      h = cv.clientHeight;
      const d = Math.min(window.devicePixelRatio || 1, 1.5);
      cv.width = w * d;
      cv.height = h * d;
      ctx.setTransform(d, 0, 0, d, 0, 0);
    };
    resize();

    const flakes = Array.from({ length: 34 }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: 0.6 + Math.random() * 1.5,
      v: 14 + Math.random() * 26,
      a: Math.random() * 6,
      gold: Math.random() < 0.35,
    }));
    let raf = 0;
    let last = performance.now();
    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      ctx.clearRect(0, 0, w, h);
      for (const f of flakes) {
        f.y += f.v * dt;
        f.a += dt;
        f.x += Math.sin(f.a) * 12 * dt;
        if (f.y > h + 4) {
          f.y = -4;
          f.x = Math.random() * w;
        }
        ctx.globalAlpha = 0.25 + f.r * 0.25;
        ctx.fillStyle = f.gold ? "#ffcf70" : "#fff";
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
      raf = requestAnimationFrame(draw);
    };
    const toggle = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden) {
        last = performance.now();
        raf = requestAnimationFrame(draw);
      }
    };
    toggle();
    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", toggle);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", toggle);
    };
  }, []);

  return <canvas ref={ref} aria-hidden="true" className="fixed inset-0 mx-auto w-full max-w-md h-full z-30 pointer-events-none" />;
}
