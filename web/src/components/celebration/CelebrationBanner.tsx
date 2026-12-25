import { useEffect, useMemo, useState, type CSSProperties } from "react";
import clsx from "clsx";
import { X } from "lucide-react";
import { themeById } from "@/lib/celebrations/themes";
import type { Occasion, Particle, Theme } from "@/lib/celebrations/types";
import { Motif } from "./Motifs";

/** A small seeded random generator, so the same occasion always scatters its pieces the same way. */
function rng(seed: string) {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shape(kind: Particle) {
  switch (kind) {
    case "petal": return <ellipse cx="6" cy="6" rx="2.6" ry="5.4" />;
    case "leaf": return <path d="M6 0.5c4.500 2 5.500 6.500 0 11C0.500 7 1.500 2.500 6 0.500Z" />;
    case "snow": return <circle cx="6" cy="6" r="4" />;
    case "spark": return <path d="M6 0l1.500 4.500L12 6 7.500 7.500 6 12 4.500 7.500 0 6l4.500-1.500Z" />;
    case "confetti": return <rect x="3" y="1" width="6" height="10" rx="1" />;
    case "dot": return <circle cx="6" cy="6" r="4.800" />;
    case "ember": return <path d="M6 0c3 3 4 5 4 7a4 4 0 0 1-8 0c0-2 1-4 4-7Z" />;
    case "star": return <path d="M6 0.500l1.700 3.600 3.800.5-2.800 2.700.7 3.900L6 9.400l-3.400 1.800.7-3.900L.5 4.600l3.800-.5Z" />;
    case "rain": return <path d="M6 0c2 3 3 5 3 7a3 3 0 0 1-6 0c0-2 1-4 3-7Z" />;
    case "bubble": return <circle cx="6" cy="6" r="4.500" fill="none" strokeWidth="1.500" />;
  }
}

const RISING = new Set<Particle>(["ember", "bubble"]);

function Particles({ themes, solemn }: { themes: Theme[]; solemn: boolean }) {
  const pieces = useMemo(() => {
    const rand = rng(themes.map((t) => t.id).join("+"));
    const accents = [...new Set(themes.flatMap((t) => t.colors.slice(2)))];
    const total = solemn ? 12 : 30;
    return Array.from({ length: total }, (_, i) => {
      const kind = themes[i % themes.length].particle;
      const dur = (solemn ? 8 : 4.200) + rand() * (solemn ? 5 : 4);
      return {
        kind,
        left: rand() * 100,
        size: 7 + rand() * 9,
        color: accents[Math.floor(rand() * accents.length)] ?? "#fff",
        dur,
        delay: -rand() * dur,
        dx: (rand() - 0.5) * 70,
        rot: (rand() - 0.5) * 540,
        opacity: 0.55 + rand() * 0.4,
        hideOnPhone: i % 2 === 1,
      };
    });
  }, [themes, solemn]);

  return (
    <>
      {pieces.map((p, i) => (
        <span
          key={i}
          className={clsx("cele-particle", p.hideOnPhone && "max-sm:hidden")}
          style={
            {
              left: `${p.left}%`,
              width: p.size,
              height: p.size,
              opacity: p.opacity,
              animationName: RISING.has(p.kind) ? "cele-rise" : "cele-fall",
              animationDuration: `${p.dur}s`,
              animationDelay: `${p.delay}s`,
              "--dx": `${p.dx}px`,
              "--rot": `${p.rot}deg`,
            } as CSSProperties
          }
        >
          <svg viewBox="0 0 12 12" width="100%" height="100%" fill={p.color} stroke={p.color} strokeWidth="0" aria-hidden>
            {shape(p.kind)}
          </svg>
        </span>
      ))}
    </>
  );
}

function backgroundFor(themes: Theme[]): string {
  const a = themes[0];
  if (a.id === "navratri") return `linear-gradient(100deg, ${a.colors.slice(0, 6).join(", ")})`;
  if (themes.length === 1) return `linear-gradient(100deg, ${a.colors[0]}, ${a.colors[1]})`;
  const b = themes[1];
  return `linear-gradient(100deg, ${a.colors[0]}, ${a.colors[1]} 48%, ${b.colors[0]} 52%, ${b.colors[1]})`;
}

/**
 * The celebration banner: it slides in under the top bar, stays for exactly `durationMs`, then fades out and calls
 * onDone. It never takes clicks (only the small close button does), so nothing on the page is blocked.
 */
export function CelebrationBanner({
  occasions,
  durationMs,
  onDone,
  inline = false,
}: {
  occasions: Occasion[];
  durationMs: number;
  onDone: () => void;
  /** Shown in the page flow instead of over it (the admin preview). */
  inline?: boolean;
}) {
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    setLeaving(false);
    const out = setTimeout(() => setLeaving(true), Math.max(0, durationMs - 500));
    const done = setTimeout(onDone, durationMs);
    return () => {
      clearTimeout(out);
      clearTimeout(done);
    };
    // onDone is intentionally left out: a new function each render must not restart the timer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [durationMs, occasions]);

  const themes = useMemo(() => {
    const seen = new Set<string>();
    const list: Theme[] = [];
    for (const o of occasions) for (const id of o.themeIds) {
      const t = themeById(id);
      if (t && !seen.has(id)) {
        seen.add(id);
        list.push(t);
      }
    }
    return list.slice(0, 4);
  }, [occasions]);

  const motifs = useMemo(() => {
    const pool: string[] = [];
    for (let i = 0; i < 4; i++) for (const t of themes) if (t.motifs[i] && !pool.includes(t.motifs[i])) pool.push(t.motifs[i]);
    return pool.slice(0, 6);
  }, [themes]);

  if (!themes.length) return null;
  const primary = themes[0];
  const solemn = themes.every((t) => t.solemn);
  const ink = primary.ink === "light" ? "#ffffff" : "#0f172a";
  const left = motifs.filter((_, i) => i % 2 === 0);
  const right = motifs.filter((_, i) => i % 2 === 1);
  const headline = occasions[0];
  const others = occasions.slice(1).map((o) => o.title);
  const label = occasions.map((o) => o.title).join(", ");

  const cluster = (ids: string[], side: "l" | "r") => (
    <div className={clsx("flex shrink-0 items-end gap-1 sm:gap-3", side === "r" && "flex-row-reverse")} aria-hidden>
      {ids.map((id, i) => (
        <Motif
          key={id}
          id={id}
          className={clsx("cele-motif", i === 0 ? "h-11 w-11 sm:h-[4.25rem] sm:w-[4.25rem]" : "hidden h-9 w-9 sm:block sm:h-12 sm:w-12", i === 0 ? "self-center" : "self-end")}
          style={{ "--tilt": `${(side === "l" ? -1 : 1) * (i === 0 ? 4 : 9)}deg`, animationDelay: `${i * 0.5 + (side === "r" ? 0.3 : 0)}s` } as CSSProperties}
        />
      ))}
    </div>
  );

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={label}
      className={clsx(
        "overflow-hidden",
        solemn && "cele-solemn",
        leaving ? "cele-out" : "cele-in",
        inline ? "relative rounded-xl ring-1 ring-black/10" : "pointer-events-none absolute inset-x-0 top-full z-20 shadow-[0_14px_30px_-14px_rgb(30_27_75/0.55)]"
      )}
      style={{ background: backgroundFor(themes) }}
    >
      <div className="relative h-[7rem] sm:h-32">
        <div
          className="absolute inset-0"
          style={{ backgroundImage: "radial-gradient(28rem 9rem at 12% 0%, rgb(255 255 255 / 0.30), transparent 70%), radial-gradient(24rem 9rem at 92% 100%, rgb(255 255 255 / 0.22), transparent 70%)" }}
        />
        <Particles themes={themes} solemn={solemn} />
        <div className="relative mx-auto flex h-full max-w-6xl items-center justify-between gap-2 px-3 sm:gap-4 sm:px-8">
          {cluster(left, "l")}
          <div className="min-w-0 flex-1 text-center" style={{ color: ink, textShadow: primary.ink === "light" ? "0 1px 10px rgb(0 0 0 / 0.35)" : "none" }}>
            <h2 className="font-display text-lg font-extrabold leading-tight sm:text-3xl" style={{ color: ink }}>{headline.title}</h2>
            {others.length > 0 && <p className="mt-0.5 text-sm font-semibold sm:text-base">{others.join("  ·  ")}</p>}
            {others.length === 0 && <p className="mx-auto mt-1 line-clamp-2 max-w-xl text-xs font-medium opacity-95 sm:text-sm">{headline.tagline}</p>}
          </div>
          {cluster(right, "r")}
        </div>
        <button
          type="button"
          onClick={onDone}
          aria-label="Close celebration"
          className="pointer-events-auto absolute right-2 top-2 grid h-7 w-7 place-items-center rounded-full bg-black/15 hover:bg-black/25"
          style={{ color: ink }}
        >
          <X className="h-4 w-4" aria-hidden />
        </button>
        <div className="cele-bar absolute inset-x-0 bottom-0 h-[3px] origin-left" style={{ background: ink, opacity: 0.55, animationDuration: `${durationMs}ms` }} />
      </div>
    </div>
  );
}
