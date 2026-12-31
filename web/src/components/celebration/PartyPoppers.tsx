import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Motif } from "./Motifs";

/** When each round of confetti goes off, in ms. Both corners fire together. */
const ROUNDS = [250, 850, 1600];
const LASTS_MS = 6500;
const GRAVITY = 1150; // px per second, per second
const FALLBACK = ["#f43f5e", "#fde047", "#38bdf8", "#34d399", "#a78bfa", "#fb923c"];

interface Piece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  kind: "strip" | "dot" | "ribbon";
  spin: number;
  turn: number;
  flip: number;
  sway: number;
}

/**
 * Two party poppers that go off from the bottom corners, over the whole page. Purely for show: they take no clicks, are
 * hidden from screen readers, and tidy themselves away. Nothing is drawn for people who ask their device for less motion.
 */
export function PartyPoppers({ colors, onDone }: { colors: string[]; onDone: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [out, setOut] = useState(false);
  const done = useRef(onDone);
  done.current = onDone;
  const palette = useRef([...new Set([...colors, ...FALLBACK])]);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return done.current();
    const el = canvas.current;
    const g = el?.getContext("2d");
    if (!el || !g) return done.current();
    let w = 0;
    let h = 0;
    const fit = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth;
      h = window.innerHeight;
      el.width = w * dpr;
      el.height = h * dpr;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    fit();
    window.addEventListener("resize", fit);

    const pieces: Piece[] = [];
    const rand = (a: number, b: number) => a + Math.random() * (b - a);
    const burst = () => {
      const each = w < 640 ? 45 : 90;
      // Strong enough to reach most of the way up the window, whatever its height.
      const power = Math.sqrt(2 * GRAVITY * h);
      for (const side of [1, -1]) {
        for (let i = 0; i < each; i++) {
          const angle = rand(48, 84) * (Math.PI / 180);
          const speed = power * rand(0.55, 1.08);
          const r = Math.random();
          pieces.push({
            x: side === 1 ? 46 : w - 46,
            y: h - 62,
            vx: Math.cos(angle) * speed * side * (w < 640 ? 0.55 : 1),
            vy: -Math.sin(angle) * speed,
            size: rand(6, 12),
            color: palette.current[Math.floor(Math.random() * palette.current.length)],
            kind: r < 0.6 ? "strip" : r < 0.85 ? "dot" : "ribbon",
            spin: rand(-7, 7),
            turn: rand(0, 6.28),
            flip: rand(0, 6.28),
            sway: rand(0.6, 1.6),
          });
        }
      }
    };

    let next = 0;
    let frame = 0;
    const began = performance.now();
    let last = began;
    const tick = (now: number) => {
      const t = now - began;
      const dt = Math.min(0.04, (now - last) / 1000);
      last = now;
      while (next < ROUNDS.length && t >= ROUNDS[next]) {
        burst();
        next++;
      }
      g.clearRect(0, 0, w, h);
      g.globalAlpha = Math.max(0, Math.min(1, (LASTS_MS - t) / 900));
      for (let i = pieces.length - 1; i >= 0; i--) {
        const p = pieces[i];
        p.vy += GRAVITY * dt;
        // Paper slows down quickly: it shoots up, then flutters down.
        p.vx *= 1 - 0.9 * dt;
        if (p.vy > 190) p.vy = 190;
        p.x += (p.vx + Math.sin(p.flip) * 38 * p.sway * (p.vy > 0 ? 1 : 0)) * dt;
        p.y += p.vy * dt;
        p.turn += p.spin * dt;
        p.flip += 5 * p.sway * dt;
        if (p.y > h + 30) {
          pieces.splice(i, 1);
          continue;
        }
        g.save();
        g.translate(p.x, p.y);
        g.rotate(p.turn);
        g.fillStyle = g.strokeStyle = p.color;
        if (p.kind === "dot") {
          g.beginPath();
          g.arc(0, 0, p.size / 2.6, 0, 6.29);
          g.fill();
        } else if (p.kind === "strip") {
          g.scale(1, Math.cos(p.flip));
          g.fillRect(-p.size / 2, -p.size / 3.4, p.size, p.size / 1.7);
        } else {
          g.lineWidth = 2.4;
          g.beginPath();
          for (let k = 0; k <= 10; k++) g.lineTo(k * 2.4 - 12, Math.sin(k * 0.9 + p.flip) * 4);
          g.stroke();
        }
        g.restore();
      }
      if (t < LASTS_MS) frame = requestAnimationFrame(tick);
      else done.current();
    };
    frame = requestAnimationFrame(tick);
    const leave = window.setTimeout(() => setOut(true), ROUNDS[ROUNDS.length - 1] + 900);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(leave);
      window.removeEventListener("resize", fit);
    };
  }, []);

  // At the top level of the page: the top bar's glass effect would otherwise trap it inside the bar.
  return createPortal(
    <div className="pointer-events-none fixed inset-0 z-[60] overflow-hidden" aria-hidden>
      <canvas ref={canvas} className="absolute inset-0 h-full w-full" />
      <span className={`popper-corner absolute bottom-1 left-1 ${out ? "popper-out" : ""}`}><Motif id="popper" className="h-20 w-20 sm:h-24 sm:w-24" /></span>
      <span className={`popper-corner popper-right absolute bottom-1 right-1 ${out ? "popper-out" : ""}`}><Motif id="popper" className="h-20 w-20 sm:h-24 sm:w-24" /></span>
    </div>,
    document.body
  );
}
