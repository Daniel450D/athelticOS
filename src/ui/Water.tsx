import { useEffect, useRef } from 'react';

/** Bewegte Wasserlinien. `energy` (0–1) hebt die Wellen: Belastungswochen sind rauer als Erholungswochen. */
export function Water({ energy = 0.5, seed = 0 }: { energy?: number; seed?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current!; const g = cv.getContext('2d')!;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0; let w = 0; let h = 0; let visible = false;
    const LINES = 26;
    const draw = (t: number) => {
      const time = t / 1000 + seed * 40;
      g.clearRect(0, 0, w, h);
      for (let i = 0; i < LINES; i++) {
        const k = i / (LINES - 1); // hinten → vorn
        const y0 = h * (0.5 + 0.54 * k ** 1.6);
        const amp = (3 + 30 * k) * (0.35 + energy);
        const len = 0.012 - 0.0075 * k;
        g.beginPath();
        for (let x = -10; x <= w + 10; x += 10) {
          const y = y0 + Math.sin(x * len + time * (0.35 + k * 0.4) + i * 0.7) * amp * 0.5
            + Math.sin(x * len * 2.3 - time * 0.5 + i * 1.9 + seed) * amp * 0.24;
          if (x < 0) g.moveTo(x, y); else g.lineTo(x, y);
        }
        g.strokeStyle = `rgba(190, 226, 232, ${0.05 + 0.3 * (1 - Math.abs(k - 0.42) * 1.5)})`;
        g.lineWidth = 0.7 + k * 1.1;
        g.stroke();
      }
    };
    const loop = (t: number) => { draw(t); raf = visible && !document.hidden ? requestAnimationFrame(loop) : 0; };
    const wake = () => { if (!still && !raf && visible && !document.hidden) raf = requestAnimationFrame(loop); };
    const ro = new ResizeObserver(() => {
      const dpr = Math.min(2, devicePixelRatio); w = cv.offsetWidth; h = cv.offsetHeight;
      cv.width = w * dpr; cv.height = h * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0); draw(performance.now());
    });
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; wake(); });
    ro.observe(cv); io.observe(cv); document.addEventListener('visibilitychange', wake);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); document.removeEventListener('visibilitychange', wake); };
  }, [energy, seed]);
  return <canvas ref={ref} aria-hidden="true" />;
}
