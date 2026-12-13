"use client";

import { useEffect, useRef } from "react";

/*
 * Hero art (stands in for the reference's earth-at-night video): a dotted globe drawn on a canvas, turning slowly, with a soft
 * rim light and nine brighter points that pulse, one per pool the board reads (five recorder routes, four v4 pools shown for
 * display). Own code, no video, no third-party art. It draws only while on screen and while the tab is visible; under
 * prefers-reduced-motion it draws one still frame.
 */

const N = 9000;
const LIGHTS = 9;

function hash(n: number) {
  const x = Math.sin(n * 127.1) * 43758.5453;
  return x - Math.floor(x);
}

/** Smooth pseudo-random field on the sphere, used to group dots into land-like patches. */
function field(x: number, y: number, z: number) {
  return Math.sin(x * 3.1 + 1.3) * Math.cos(y * 2.7 - 0.4) + Math.sin(z * 3.7 + x * 1.9) * 0.8 + Math.cos(y * 5.3 + z * 2.1) * 0.35;
}

export function NightGlobe() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const pts: { x: number; y: number; z: number; land: number; tw: number }[] = [];
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < N; i++) {
      const y = 1 - (i / (N - 1)) * 2;
      const r = Math.sqrt(1 - y * y);
      const th = golden * i;
      const x = Math.cos(th) * r;
      const z = Math.sin(th) * r;
      const f = field(x, y, z);
      pts.push({ x, y, z, land: f > 0.35 ? 1 : f > 0.05 ? 0.45 : 0.12, tw: hash(i) });
    }
    const lights = Array.from({ length: LIGHTS }, (_, k) => {
      // spread the pool lights over the land patches
      let best = pts[(k * 263 + 41) % N];
      for (let j = 0; j < 40; j++) {
        const p = pts[(k * 263 + 41 + j * 17) % N];
        if (p.land === 1 && Math.abs(p.y) < 0.75) {
          best = p;
          break;
        }
      }
      return { ...best, phase: k * 0.7 };
    });
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let visible = true;
    let rot = 0.6;
    let last = performance.now();
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);

    function size() {
      const { width, height } = canvas!.getBoundingClientRect();
      canvas!.width = Math.max(1, Math.round(width * dpr));
      canvas!.height = Math.max(1, Math.round(height * dpr));
    }

    function draw(t: number) {
      const w = canvas!.width;
      const h = canvas!.height;
      ctx!.clearRect(0, 0, w, h);
      // Composition of the reference shot: a large planet low and to the right, its limb lit, a light source upper left.
      const R = Math.max(w * 0.5, h * 0.78);
      const cx = w * 0.64;
      const cy = h * 0.5 + R * 0.62;
      // night side disc (slightly lighter than the sky) and the lit limb
      const disc = ctx!.createRadialGradient(cx - R * 0.35, cy - R * 0.45, R * 0.1, cx, cy, R);
      disc.addColorStop(0, "rgba(255,255,255,0.06)");
      disc.addColorStop(0.7, "rgba(255,255,255,0.015)");
      disc.addColorStop(1, "rgba(255,255,255,0.04)");
      ctx!.fillStyle = disc;
      ctx!.beginPath();
      ctx!.arc(cx, cy, R, 0, Math.PI * 2);
      ctx!.fill();
      const g = ctx!.createRadialGradient(cx, cy, R * 0.97, cx, cy, R * 1.08);
      g.addColorStop(0, "rgba(255,255,255,0.32)");
      g.addColorStop(0.35, "rgba(255,255,255,0.10)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx!.fillStyle = g;
      ctx!.beginPath();
      ctx!.arc(cx, cy, R * 1.08, 0, Math.PI * 2);
      ctx!.fill();
      // light source beyond the limb (white flare, no colour)
      const sx = w * 0.1;
      const sy = h * 0.28;
      const sun = ctx!.createRadialGradient(sx, sy, 0, sx, sy, Math.max(w, h) * 0.22);
      sun.addColorStop(0, "rgba(255,255,255,0.85)");
      sun.addColorStop(0.06, "rgba(255,255,255,0.35)");
      sun.addColorStop(0.3, "rgba(255,255,255,0.06)");
      sun.addColorStop(1, "rgba(255,255,255,0)");
      ctx!.fillStyle = sun;
      ctx!.fillRect(0, 0, w, h);
      const tilt = -0.35;
      const cr = Math.cos(rot);
      const sr = Math.sin(rot);
      const ct = Math.cos(tilt);
      const st = Math.sin(tilt);
      const proj = (p: { x: number; y: number; z: number }) => {
        const x1 = p.x * cr + p.z * sr;
        const z1 = -p.x * sr + p.z * cr;
        const y2 = p.y * ct - z1 * st;
        const z2 = p.y * st + z1 * ct;
        return { sx: cx + x1 * R, sy: cy - y2 * R, z: z2 };
      };
      for (const p of pts) {
        const q = proj(p);
        if (q.z < -0.05) continue;
        const light = 0.35 + 0.65 * Math.max(0, q.z);
        const a = Math.min(1, p.land * light * (0.8 + 0.4 * Math.sin(t / 900 + p.tw * 6.28)) * 1.25);
        ctx!.fillStyle = `rgba(255,255,255,${a.toFixed(3)})`;
        const s = (p.land === 1 ? 1.8 : 1.2) * dpr;
        ctx!.fillRect(q.sx - s / 2, q.sy - s / 2, s, s);
      }
      for (const L of lights) {
        const q = proj(L);
        if (q.z < 0.02) continue;
        const pulse = 0.5 + 0.5 * Math.sin(t / 700 + L.phase);
        const rr = (8 + pulse * 16) * dpr;
        const lg = ctx!.createRadialGradient(q.sx, q.sy, 0, q.sx, q.sy, rr);
        lg.addColorStop(0, `rgba(255,255,255,${(0.9 * q.z).toFixed(3)})`);
        lg.addColorStop(1, "rgba(255,255,255,0)");
        ctx!.fillStyle = lg;
        ctx!.beginPath();
        ctx!.arc(q.sx, q.sy, rr, 0, Math.PI * 2);
        ctx!.fill();
      }
    }

    function frame(now: number) {
      const dt = Math.min(64, now - last);
      last = now;
      rot += dt * 0.00005;
      draw(now);
      if (visible && document.visibilityState === "visible") raf = requestAnimationFrame(frame);
      else raf = 0;
    }

    const start = () => {
      if (!raf && !reduce && visible && document.visibilityState === "visible") {
        last = performance.now();
        raf = requestAnimationFrame(frame);
      }
    };
    size();
    draw(0);
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible) start();
    });
    io.observe(canvas);
    const onVis = () => start();
    document.addEventListener("visibilitychange", onVis);
    const ro = new ResizeObserver(() => {
      size();
      draw(performance.now());
    });
    ro.observe(canvas);
    start();
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);
  return <canvas ref={ref} className="absolute inset-0 h-full w-full" aria-hidden="true" data-testid="globe" />;
}
