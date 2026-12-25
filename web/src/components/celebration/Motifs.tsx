import type { CSSProperties, ReactNode } from "react";

/**
 * The picture library for the celebration banner: small flat illustrations drawn in code (SVG), so there is nothing to
 * download and they stay sharp at any size. Each is drawn on a 48 by 48 square and uses its own natural colours.
 */

const rays = (n: number, r1: number, r2: number, cx = 24, cy = 24) =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return `M${(cx + Math.cos(a) * r1).toFixed(1)} ${(cy + Math.sin(a) * r1).toFixed(1)}L${(cx + Math.cos(a) * r2).toFixed(1)} ${(cy + Math.sin(a) * r2).toFixed(1)}`;
  }).join("");

/** A ring of petals (flower arrangements such as Pookalam and Bathukamma). */
function bloom(outer: string[], inner: string[], core: string, mid?: string[]): ReactNode {
  return (
    <g>
      <circle cx="24" cy="24" r="22" fill="#14532d" opacity=".28" />
      {outer.map((c, i) => <ellipse key={`o${i}`} cx="24" cy="7.5" rx="3.6" ry="6" fill={c} transform={`rotate(${(i * 360) / outer.length} 24 24)`} />)}
      {(mid ?? []).map((c, i) => <ellipse key={`m${i}`} cx="24" cy="13" rx="3" ry="5" fill={c} transform={`rotate(${(i * 360) / (mid ?? []).length + 12} 24 24)`} />)}
      {inner.map((c, i) => <ellipse key={`i${i}`} cx="24" cy="17.5" rx="2.6" ry="4.2" fill={c} transform={`rotate(${(i * 360) / inner.length} 24 24)`} />)}
      <circle cx="24" cy="24" r="4.2" fill={core} />
      <circle cx="24" cy="24" r="1.8" fill="#fff" opacity=".8" />
    </g>
  );
}

const flame = (x: number, y: number, s = 1) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    <path d="M0 -9c3 4 4.5 6.5 4.5 9.5a4.5 4.5 0 0 1-9 0c0-3 1.5-5.5 4.5-9.5Z" fill="#fbbf24" />
    <path d="M0 -4c1.6 2.2 2.4 3.6 2.4 5a2.4 2.4 0 0 1-4.8 0c0-1.4.8-2.8 2.4-5Z" fill="#fff7ed" />
  </g>
);

const smallDiya = (x: number, y: number, s = 1) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    <path d="M-8 0h16c0 5-3.5 8-8 8s-8-3-8-8Z" fill="#b45309" />
    <ellipse cx="0" cy="0" rx="8" ry="1.8" fill="#d97706" />
    {flame(0, -1, 0.7)}
  </g>
);

export const MOTIFS: Record<string, () => ReactNode> = {
  kite: () => (
    <g>
      <path d="M24 3 40 21 24 38 8 21Z" fill="#ef4444" />
      <path d="M24 3 40 21 24 21Z" fill="#facc15" />
      <path d="M24 21 24 38 8 21Z" fill="#2563eb" />
      <path d="M24 3v35M8 21h32" stroke="#fff" strokeOpacity=".75" strokeWidth="1" />
      <path d="M24 38c-4 3 4 5 0 8" fill="none" stroke="#e2e8f0" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M21 41l3 1.5-3 1.5ZM27 44l-3 1.5 3 1.5Z" fill="#facc15" />
    </g>
  ),
  diya: () => (
    <g>
      <circle cx="24" cy="18" r="14" fill="#fde68a" opacity=".3" />
      <path d="M5 28h38c0 9-8 14-19 14S5 37 5 28Z" fill="#b45309" />
      <path d="M5 28h38c-2 3-10 5-19 5S7 31 5 28Z" fill="#d97706" />
      <ellipse cx="24" cy="28" rx="19" ry="3.2" fill="#92400e" />
      <path d="M12 36c8 3 16 3 24 0" fill="none" stroke="#fde68a" strokeWidth="1.5" strokeDasharray="2 3" />
      {flame(24, 24, 1.5)}
    </g>
  ),
  diyarow: () => (
    <g>
      {smallDiya(10, 36, 0.85)}
      {smallDiya(24, 30, 0.95)}
      {smallDiya(38, 36, 0.85)}
      <circle cx="24" cy="18" r="16" fill="#fde68a" opacity=".18" />
    </g>
  ),
  pot: () => (
    <g>
      <path d="M13 24h22l3 8c0 8-6 12-14 12s-14-4-14-12Z" fill="#c2410c" />
      <path d="M10 22h28v5H10Z" fill="#9a3412" />
      <path d="M11 33c8 3 18 3 26 0" fill="none" stroke="#fde68a" strokeWidth="2" strokeDasharray="3 3" />
      <path d="M12 22v7a2 2 0 0 0 4 0v-7M31 22v10a2 2 0 0 0 4 0V22" fill="#fff" />
      <circle cx="16" cy="18" r="6" fill="#fff" />
      <circle cx="25" cy="14" r="7.5" fill="#fff" />
      <circle cx="33" cy="18" r="6" fill="#fff" />
      <circle cx="22" cy="12" r="2" fill="#f1f5f9" />
      <path d="M36 17c3-5 8-6 10-13-6 2-10 6-10 13Z" fill="#65a30d" />
    </g>
  ),
  sugarcane: () => (
    <g>
      <path d="M13 45 29 7" stroke="#4d7c0f" strokeWidth="6" strokeLinecap="round" />
      <path d="M26 46 40 10" stroke="#65a30d" strokeWidth="6" strokeLinecap="round" />
      <path d="M10 37l6-2.5M15 26l6-2.5M20 15l6-2.5M24 38l6-2.5M29 27l6-2.5M34 17l5-2" stroke="#d9f99d" strokeWidth="1.6" />
      <path d="M29 7c-5-5-12-4-14 0 6 0 11 1 14 0Z" fill="#84cc16" />
      <path d="M40 10c6-4 8-1 6 4-5 0-6-2-6-4Z" fill="#a3e635" />
    </g>
  ),
  marigold: () => (
    <g>
      {[0, 45, 90, 135].map((r) => <ellipse key={r} cx="24" cy="24" rx="20" ry="8.5" fill="#f59e0b" transform={`rotate(${r} 24 24)`} />)}
      {[22, 67, 112, 157].map((r) => <ellipse key={r} cx="24" cy="24" rx="17" ry="6" fill="#fb923c" transform={`rotate(${r} 24 24)`} />)}
      <circle cx="24" cy="24" r="6.5" fill="#b45309" />
      <circle cx="24" cy="24" r="3" fill="#78350f" />
    </g>
  ),
  lotus: () => (
    <g>
      <ellipse cx="24" cy="42" rx="19" ry="3.2" fill="#22c55e" />
      <path d="M24 41C14 38 8 30 10 20c6 2 11 8 14 21Z" fill="#f9a8d4" />
      <path d="M24 41C34 38 40 30 38 20c-6 2-11 8-14 21Z" fill="#f9a8d4" />
      <path d="M24 5c8 8 9 22 0 36C15 27 16 13 24 5Z" fill="#f472b6" />
      <path d="M24 12c5 6 5 17 0 26-5-9-5-20 0-26Z" fill="#fbcfe8" />
    </g>
  ),
  mangoleaf: () => (
    <g>
      <path d="M5 41C7 19 21 6 43 5c0 20-12 34-38 36Z" fill="#15803d" />
      <path d="M5 41 39 9" stroke="#bbf7d0" strokeWidth="1.6" />
      <path d="M13 32l1-8M20 26l1-9M28 19l0-8M15 34l8-1M23 28l8-2M31 21l7-2" stroke="#86efac" strokeWidth="1" opacity=".8" />
    </g>
  ),
  neem: () => (
    <g>
      <path d="M8 44C16 32 28 20 40 6" stroke="#166534" strokeWidth="2.5" fill="none" strokeLinecap="round" />
      {[[14, 36, -30], [20, 29, 40], [25, 24, -35], [30, 18, 40], [35, 12, -30], [18, 32, 130], [28, 22, 130], [37, 10, 120]].map(([x, y, r], i) => (
        <ellipse key={i} cx={x} cy={y} rx="2.6" ry="6" fill={i % 2 ? "#16a34a" : "#22c55e"} transform={`rotate(${r} ${x} ${y})`} />
      ))}
    </g>
  ),
  rawmango: () => (
    <g>
      <path d="M24 12c10 0 18 8 14 20-3 8-10 11-15 11S10 40 9 30C8 20 14 12 24 12Z" fill="#84cc16" />
      <path d="M24 12c-3 6-3 18 4 29" stroke="#65a30d" strokeWidth="1.4" fill="none" />
      <path d="M24 12c0-4 1-7 3-9" stroke="#78350f" strokeWidth="2" fill="none" strokeLinecap="round" />
      <path d="M27 5c5-3 10-1 12 3-6 1-10 0-12-3Z" fill="#15803d" />
      <path d="M16 20c-2 3-2 6-1 9" stroke="#d9f99d" strokeWidth="2" fill="none" strokeLinecap="round" opacity=".7" />
    </g>
  ),
  bonfire: () => (
    <g>
      <path d="M7 41 33 35M41 41 15 35" stroke="#78350f" strokeWidth="5" strokeLinecap="round" />
      <path d="M24 3c8 8 13 14 13 22a13 13 0 0 1-26 0c0-5 3-9 6-12 0 4 2 6 4 6 0-6 0-10 3-16Z" fill="#f97316" />
      <path d="M24 15c5 5 8 9 8 14a8 8 0 0 1-16 0c0-4 3-8 8-14Z" fill="#fbbf24" />
      <path d="M24 25c3 3 4 5 4 7a4 4 0 0 1-8 0c0-2 1-4 4-7Z" fill="#fff7ed" />
    </g>
  ),
  bell: () => (
    <g>
      <path d="M24 4a3 3 0 0 1 3 3c8 2 12 9 12 18l4 6H5l4-6c0-9 4-16 12-18a3 3 0 0 1 3-3Z" fill="#f59e0b" />
      <path d="M16 16c-3 4-4 9-4 14" stroke="#fde68a" strokeWidth="2.4" fill="none" strokeLinecap="round" />
      <path d="M8 36h32" stroke="#b45309" strokeWidth="2" />
      <circle cx="24" cy="39" r="4" fill="#b45309" />
    </g>
  ),
  cow: () => (
    <g>
      <path d="M12 12C5 11 3 6 5 3c4 0 8 3 9 7M36 12c7-1 9-6 7-9-4 0-8 3-9 7" fill="none" stroke="#e2e8f0" strokeWidth="3" strokeLinecap="round" />
      <ellipse cx="8" cy="19" rx="6" ry="3.4" fill="#fff" transform="rotate(-18 8 19)" />
      <ellipse cx="40" cy="19" rx="6" ry="3.4" fill="#fff" transform="rotate(18 40 19)" />
      <path d="M14 10c0-3 20-3 20 0 2 10 4 18-2 28-3 5-13 5-16 0-6-10-4-18-2-28Z" fill="#fef3c7" />
      <path d="M14 10c5-2 9 0 9 6-6 2-8-1-9-6Z" fill="#92400e" />
      <ellipse cx="24" cy="34" rx="8" ry="6" fill="#fda4af" />
      <circle cx="21" cy="34" r="1.2" fill="#9f1239" /><circle cx="27" cy="34" r="1.2" fill="#9f1239" />
      <circle cx="18" cy="21" r="1.7" fill="#1e293b" /><circle cx="30" cy="21" r="1.7" fill="#1e293b" />
      <path d="M12 40c4 6 20 6 24 0" stroke="#f97316" strokeWidth="3" strokeDasharray="1 4" strokeLinecap="round" fill="none" />
      <circle cx="24" cy="45" r="2.6" fill="#f59e0b" />
    </g>
  ),
  trishul: () => (
    <g>
      <path d="M24 45V13" stroke="#cbd5e1" strokeWidth="3" strokeLinecap="round" />
      <path d="M11 13c0 9 4 13 13 13s13-4 13-13" fill="none" stroke="#e2e8f0" strokeWidth="3" strokeLinecap="round" />
      <path d="M11 13V7M37 13V7M24 13V5" stroke="#e2e8f0" strokeWidth="3" strokeLinecap="round" />
      <path d="M24 0l-3.6 7h7.2ZM11 1l-3.6 7h7.2ZM37 1l-3.6 7h7.2Z" fill="#f8fafc" />
      <path d="M21 33h6M21 37h6" stroke="#ef4444" strokeWidth="2" />
    </g>
  ),
  damaru: () => (
    <g>
      <path d="M8 8h32L28 24l12 16H8l12-16Z" fill="#d97706" />
      <path d="M8 8h32M8 40h32" stroke="#fde68a" strokeWidth="2.4" />
      <path d="M24 24 5 17M24 24l19 7" stroke="#ef4444" strokeWidth="2" />
      <circle cx="5" cy="17" r="2.4" fill="#ef4444" /><circle cx="43" cy="31" r="2.4" fill="#ef4444" />
    </g>
  ),
  bilva: () => (
    <g>
      <path d="M24 44V28" stroke="#166534" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M24 28C17 24 14 15 24 4c10 11 7 20 0 24Z" fill="#22c55e" />
      <path d="M22 30C12 33 6 28 6 19c9-2 15 2 16 11Z" fill="#16a34a" />
      <path d="M26 30c10 3 16-2 16-11-9-2-15 2-16 11Z" fill="#16a34a" />
      <path d="M24 28V8" stroke="#bbf7d0" strokeWidth="1.2" />
    </g>
  ),
  moon: () => (
    <g>
      <path d="M30 5a19 19 0 1 0 13 32A16 16 0 0 1 30 5Z" fill="#fef3c7" />
      <path d="M41 9l1.2 2.6 2.8.4-2 2 .5 2.8-2.5-1.4-2.5 1.4.5-2.8-2-2 2.8-.4Z" fill="#fde68a" />
    </g>
  ),
  fullmoon: () => (
    <g>
      <circle cx="24" cy="24" r="22" fill="#fef9c3" opacity=".22" />
      <circle cx="24" cy="24" r="16" fill="#fef9c3" />
      <circle cx="19" cy="20" r="3.4" fill="#fde68a" /><circle cx="30" cy="27" r="4.4" fill="#fde68a" /><circle cx="21" cy="31" r="2.2" fill="#fde68a" />
    </g>
  ),
  rangoli: () => (
    <g>
      <circle cx="24" cy="24" r="21" fill="#fff" opacity=".18" />
      {["#ec4899", "#facc15", "#22c55e", "#3b82f6", "#f97316", "#a855f7", "#ec4899", "#facc15"].map((c, i) => (
        <ellipse key={i} cx="24" cy="9" rx="4.4" ry="8" fill={c} transform={`rotate(${i * 45} 24 24)`} />
      ))}
      {["#fff", "#fb923c", "#fff", "#fb923c", "#fff", "#fb923c", "#fff", "#fb923c"].map((c, i) => (
        <circle key={i} cx="24" cy="15" r="2" fill={c} transform={`rotate(${i * 45 + 22} 24 24)`} />
      ))}
      <circle cx="24" cy="24" r="6" fill="#facc15" /><circle cx="24" cy="24" r="3" fill="#dc2626" />
    </g>
  ),
  kolam: () => (
    <g>
      {[[24, 6], [14, 15], [34, 15], [6, 24], [24, 24], [42, 24], [14, 33], [34, 33], [24, 42]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="2" fill="#fff" />)}
      <path d="M24 6 42 24 24 42 6 24Z" fill="none" stroke="#fff" strokeWidth="2" />
      <path d="M24 6c6 6 6 12 0 18-6-6-6-12 0-18ZM42 24c-6 6-12 6-18 0 6-6 12-6 18 0ZM24 42c-6-6-6-12 0-18 6 6 6 12 0 18ZM6 24c6-6 12-6 18 0-6 6-12 6-18 0Z" fill="none" stroke="#fde68a" strokeWidth="1.6" />
    </g>
  ),
  pichkari: () => (
    <g>
      <rect x="5" y="19" width="27" height="12" rx="4" fill="#ec4899" />
      <rect x="29" y="22" width="14" height="5.5" rx="2.5" fill="#a21caf" />
      <path d="M11 31v9h7v-9" fill="#7c3aed" />
      <rect x="1" y="23" width="6" height="4.5" fill="#facc15" />
      <circle cx="45" cy="21" r="2" fill="#38bdf8" /><circle cx="46" cy="29" r="1.8" fill="#f472b6" /><circle cx="43" cy="14" r="1.6" fill="#facc15" />
    </g>
  ),
  splash: () => (
    <g>
      <circle cx="24" cy="25" r="12" fill="#ec4899" />
      <circle cx="13" cy="15" r="7" fill="#facc15" />
      <circle cx="35" cy="13" r="6" fill="#22c55e" />
      <circle cx="37" cy="35" r="8" fill="#3b82f6" />
      <circle cx="12" cy="36" r="6" fill="#a855f7" />
      <circle cx="24" cy="5" r="2.4" fill="#f97316" /><circle cx="44" cy="24" r="2.4" fill="#06b6d4" /><circle cx="4" cy="26" r="2" fill="#ef4444" />
    </g>
  ),
  bow: () => (
    <g>
      <path d="M13 5c15 6 15 32 0 38" fill="none" stroke="#fcd34d" strokeWidth="4" strokeLinecap="round" />
      <path d="M13 5v38" stroke="#f8fafc" strokeWidth="1.4" />
      <path d="M6 24H43" stroke="#fde68a" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M47 24l-8-4.5v9Z" fill="#e2e8f0" />
      <path d="M6 24l-4-4M6 24l-4 4M10 24l-4-4M10 24l-4 4" stroke="#ef4444" strokeWidth="1.6" strokeLinecap="round" />
    </g>
  ),
  flute: () => (
    <g>
      <path d="M5 42 43 6" stroke="#fbbf24" strokeWidth="5" strokeLinecap="round" />
      <path d="M5 42 43 6" stroke="#b45309" strokeWidth="1.2" strokeDasharray="1 5" strokeLinecap="round" />
      {[[16, 31], [22, 25.5], [28, 20], [34, 14.5]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="1.6" fill="#78350f" />)}
      <path d="M8 39c-3 1-5 4-5 6 3-1 5-2 7-4Z" fill="#ef4444" />
    </g>
  ),
  feather: () => (
    <g>
      <path d="M24 46C22 31 22 18 24 4" stroke="#14532d" strokeWidth="2" fill="none" />
      <ellipse cx="24" cy="18" rx="11" ry="16" fill="#16a34a" />
      <ellipse cx="24" cy="17" rx="7.5" ry="11.5" fill="#0ea5e9" />
      <ellipse cx="24" cy="16" rx="4.6" ry="7.4" fill="#1e3a8a" />
      <ellipse cx="24" cy="15" rx="2" ry="3.6" fill="#22d3ee" />
    </g>
  ),
  matki: () => (
    <g>
      <path d="M24 12V2M18 12 10 3M30 12 38 3" stroke="#fbbf24" strokeWidth="1.8" />
      <path d="M17 12h14v5H17Z" fill="#c2410c" />
      <path d="M15 17h18l4 8c1 10-6 19-13 19S10 35 11 25Z" fill="#ea580c" />
      <path d="M12 29c8 5 16 5 24 0" fill="none" stroke="#fde68a" strokeWidth="2" strokeDasharray="3 3" />
      <path d="M33 36c4 1 8 4 9 8M15 36c-4 1-8 4-9 8" stroke="#ec4899" strokeWidth="2.4" strokeLinecap="round" fill="none" />
    </g>
  ),
  kalash: () => (
    <g>
      <path d="M14 18h20l3 9c0 9-6 15-13 15S11 36 11 27Z" fill="#f59e0b" />
      <path d="M13 18c0-3 22-3 22 0v3H13Z" fill="#d97706" />
      <path d="M11 29c8 4 18 4 26 0" fill="none" stroke="#dc2626" strokeWidth="3" />
      <path d="M24 16C16 15 12 9 13 4c7 1 10 5 11 12ZM24 16c8-1 12-7 11-12-7 1-10 5-11 12ZM24 16C22 10 22 6 24 2c2 4 2 8 0 14Z" fill="#16a34a" />
      <circle cx="24" cy="9" r="5.6" fill="#92400e" />
      <circle cx="22" cy="8" r="1" fill="#451a03" /><circle cx="26" cy="8" r="1" fill="#451a03" /><circle cx="24" cy="11" r="1" fill="#451a03" />
    </g>
  ),
  coin: () => (
    <g>
      <circle cx="24" cy="24" r="19" fill="#fbbf24" />
      <circle cx="24" cy="24" r="15" fill="none" stroke="#b45309" strokeWidth="2" />
      <path d="M24 13l3.2 7 7.4.7-5.6 5 1.8 7.3L24 29l-6.8 4 1.8-7.3-5.6-5 7.4-.7Z" fill="#b45309" />
    </g>
  ),
  thali: () => (
    <g>
      <ellipse cx="24" cy="31" rx="21" ry="10" fill="#94a3b8" />
      <ellipse cx="24" cy="29" rx="17" ry="7.5" fill="#f1f5f9" />
      {smallDiya(24, 26, 0.9)}
      <circle cx="12" cy="30" r="3" fill="#f59e0b" /><circle cx="36" cy="30" r="3" fill="#f59e0b" />
      <circle cx="17" cy="34" r="2.2" fill="#dc2626" /><circle cx="31" cy="34" r="2.2" fill="#fff" stroke="#e2e8f0" />
    </g>
  ),
  sieve: () => (
    <g>
      <circle cx="24" cy="24" r="18" fill="#fde68a" opacity=".16" />
      <circle cx="24" cy="24" r="17" fill="none" stroke="#fbbf24" strokeWidth="3" />
      <path d="M12 16h24M8 24h32M12 32h24M16 10v28M24 7v34M32 10v28" stroke="#fde68a" strokeWidth="1" opacity=".85" />
    </g>
  ),
  conch: () => (
    <g>
      <path d="M8 31c-2-12 8-22 20-22 9 0 14 6 12 13-2 9-10 17-19 17-8 0-12-4-13-8Z" fill="#fef3c7" />
      <path d="M14 30c0-7 6-13 14-13 6 0 9 4 8 9M20 31c0-4 4-8 9-8" fill="none" stroke="#f59e0b" strokeWidth="2" strokeLinecap="round" />
      <path d="M36 11c4-4 8-5 9-4-1 4-4 8-9 9Z" fill="#fde68a" />
    </g>
  ),
  chakra: () => (
    <g>
      <circle cx="24" cy="24" r="17" fill="none" stroke="#38bdf8" strokeWidth="3.5" />
      <path d={rays(12, 5, 17)} stroke="#bae6fd" strokeWidth="2.4" />
      <circle cx="24" cy="24" r="5" fill="#0ea5e9" />
      <circle cx="24" cy="24" r="2" fill="#e0f2fe" />
    </g>
  ),
  veena: () => (
    <g>
      <ellipse cx="13" cy="35" rx="10" ry="8" fill="#b45309" />
      <ellipse cx="13" cy="35" rx="3.2" ry="2.6" fill="#451a03" />
      <path d="M19 30 41 8" stroke="#92400e" strokeWidth="4.5" strokeLinecap="round" />
      <circle cx="42" cy="7" r="5.2" fill="#b45309" />
      <path d="M17 33 43 9M19 35 44 11" stroke="#fef3c7" strokeWidth="0.9" />
    </g>
  ),
  book: () => (
    <g>
      <path d="M3 10c8-3 15-2 21 3v29c-6-5-13-6-21-3Z" fill="#fff" />
      <path d="M45 10c-8-3-15-2-21 3v29c6-5 13-6 21-3Z" fill="#f1f5f9" />
      <path d="M7 16c5-1 9 0 13 2M7 22c5-1 9 0 13 2M7 28c5-1 9 0 13 2M41 16c-5-1-9 0-13 2M41 22c-5-1-9 0-13 2M41 28c-5-1-9 0-13 2" stroke="#94a3b8" strokeWidth="1.4" fill="none" />
      <path d="M2 41c8-3 15-2 22 3 7-5 14-6 22-3v2c-8-3-15-2-22 3-7-5-14-6-22-3Z" fill="#b91c1c" />
    </g>
  ),
  swing: () => (
    <g>
      <path d="M5 4h38" stroke="#92400e" strokeWidth="3.2" strokeLinecap="round" />
      <path d="M12 4v31M36 4v31" stroke="#16a34a" strokeWidth="2.6" strokeDasharray="4 2" />
      <rect x="7" y="35" width="34" height="5.5" rx="2.2" fill="#b45309" />
      {[10, 17, 24, 31].map((y) => <g key={y}><circle cx="12" cy={y} r="2.2" fill="#f472b6" /><circle cx="36" cy={y} r="2.2" fill="#fb923c" /></g>)}
    </g>
  ),
  bangle: () => (
    <g>
      <ellipse cx="24" cy="34" rx="18" ry="8" fill="none" stroke="#16a34a" strokeWidth="4.5" />
      <ellipse cx="24" cy="25" rx="18" ry="8" fill="none" stroke="#dc2626" strokeWidth="4.5" />
      <ellipse cx="24" cy="16" rx="18" ry="8" fill="none" stroke="#fbbf24" strokeWidth="4.5" />
      <path d="M8 16h2M38 25h2M8 34h2" stroke="#fff" strokeWidth="1.6" opacity=".7" />
    </g>
  ),
  sun: () => (
    <g>
      <path d={rays(14, 15, 22)} stroke="#fde68a" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="24" cy="24" r="12" fill="#fbbf24" />
      <circle cx="24" cy="24" r="8" fill="#fb923c" />
    </g>
  ),
  basket: () => (
    <g>
      <path d="M10 20c0-14 28-14 28 0" fill="none" stroke="#92400e" strokeWidth="3" />
      <ellipse cx="17" cy="19" rx="4.4" ry="3" fill="#fbbf24" /><ellipse cx="26" cy="17" rx="4.4" ry="3" fill="#f59e0b" /><ellipse cx="33" cy="20" rx="4" ry="2.8" fill="#fbbf24" />
      <path d="M7 21h34l-4 22H11Z" fill="#b45309" />
      <path d="M9 28h30M10 35h28M16 21l1 22M24 21v22M32 21l-1 22" stroke="#fcd34d" strokeWidth="1.2" opacity=".75" />
    </g>
  ),
  tulsi: () => (
    <g>
      <path d="M10 30h28l-3 14H13Z" fill="#c2410c" />
      <rect x="8" y="26" width="32" height="5" rx="1.5" fill="#9a3412" />
      <path d="M24 26V12M24 22c-6-1-9-5-9-9 5 0 8 3 9 9ZM24 18c6-1 9-5 9-9-5 0-8 3-9 9ZM24 14c-3-3-3-7 0-11 3 4 3 8 0 11Z" fill="#16a34a" stroke="#15803d" strokeWidth="1" />
      <path d="M21 36h6" stroke="#fde68a" strokeWidth="2" />
    </g>
  ),
  pookalam: () => bloom(["#ef4444", "#fbbf24", "#ef4444", "#fbbf24", "#ef4444", "#fbbf24", "#ef4444", "#fbbf24", "#ef4444", "#fbbf24", "#ef4444", "#fbbf24"], ["#fff", "#f97316", "#fff", "#f97316", "#fff", "#f97316", "#fff", "#f97316"], "#7c3aed", ["#22c55e", "#f59e0b", "#22c55e", "#f59e0b", "#22c55e", "#f59e0b", "#22c55e", "#f59e0b", "#22c55e", "#f59e0b", "#22c55e", "#f59e0b"]),
  bathukamma: () => bloom(["#facc15", "#fff", "#f472b6", "#facc15", "#fff", "#f472b6", "#facc15", "#fff", "#f472b6", "#facc15", "#fff", "#f472b6"], ["#a855f7", "#fff", "#f97316", "#fde047", "#a855f7", "#fff", "#f97316", "#fde047"], "#dc2626", ["#fb923c", "#c084fc", "#fb923c", "#c084fc", "#fb923c", "#c084fc", "#fb923c", "#c084fc", "#fb923c", "#c084fc"]),
  vel: () => (
    <g>
      <path d="M24 46V22" stroke="#d1d5db" strokeWidth="3.4" strokeLinecap="round" />
      <path d="M24 1c10 8 10 19 0 26C14 20 14 9 24 1Z" fill="#e2e8f0" />
      <path d="M24 4v20" stroke="#94a3b8" strokeWidth="1.4" />
      <path d="M20 29h8l-1 5h-6Z" fill="#dc2626" />
    </g>
  ),
  rakhi: () => (
    <g>
      <path d="M17 31 9 45M31 31l8 14" stroke="#f97316" strokeWidth="2.4" strokeLinecap="round" strokeDasharray="3 2" />
      {Array.from({ length: 10 }, (_, i) => <ellipse key={i} cx="24" cy="12" rx="3.2" ry="5.4" fill={i % 2 ? "#fbbf24" : "#fde047"} transform={`rotate(${i * 36} 24 24)`} />)}
      <circle cx="24" cy="24" r="9" fill="#dc2626" />
      <circle cx="24" cy="24" r="5.4" fill="#fde047" />
      <circle cx="24" cy="24" r="2.4" fill="#16a34a" />
    </g>
  ),
  thread: () => (
    <g>
      <circle cx="24" cy="24" r="17" fill="#dc2626" />
      <circle cx="24" cy="24" r="13" fill="none" stroke="#fde047" strokeWidth="2" strokeDasharray="3 2" />
      <circle cx="24" cy="24" r="8.5" fill="none" stroke="#fb923c" strokeWidth="2" strokeDasharray="3 2" />
      <circle cx="24" cy="24" r="4" fill="#fde047" />
    </g>
  ),
  banyan: () => (
    <g>
      <path d="M22 44V28M26 44V26" stroke="#78350f" strokeWidth="4" />
      <circle cx="14" cy="18" r="9" fill="#15803d" /><circle cx="34" cy="18" r="9" fill="#166534" /><circle cx="24" cy="11" r="10" fill="#16a34a" />
      <path d="M9 24v15M15 26v10M33 26v13M39 24v10" stroke="#a16207" strokeWidth="1.8" strokeLinecap="round" />
    </g>
  ),
  serpent: () => (
    <g>
      <path d="M9 41c11 3 20-3 14-11s-3-15 7-15c8 0 9 8 4 11" fill="none" stroke="#15803d" strokeWidth="6.5" strokeLinecap="round" />
      <path d="M9 41c11 3 20-3 14-11s-3-15 7-15c8 0 9 8 4 11" fill="none" stroke="#bbf7d0" strokeWidth="1.8" strokeDasharray="1 5" strokeLinecap="round" />
      <ellipse cx="36" cy="27" rx="6" ry="4.4" fill="#16a34a" transform="rotate(-30 36 27)" />
      <circle cx="37" cy="25" r="1.2" fill="#fff" /><path d="M41 30l4 2M41 30l3 3" stroke="#dc2626" strokeWidth="1.4" />
    </g>
  ),
  flag: () => (
    <g>
      <path d="M11 3v43" stroke="#78350f" strokeWidth="3.2" strokeLinecap="round" />
      <path d="M11 5c9-3 17 3 28 0l-7 9 7 9c-11 3-19-3-28 0Z" fill="#f97316" />
      <path d="M11 5c9-3 17 3 28 0l-3.5 4.5c-11 3-17-3-24.5 0Z" fill="#fb923c" />
    </g>
  ),
  kflag: () => (
    <g>
      <path d="M9 3v43" stroke="#78350f" strokeWidth="3.2" strokeLinecap="round" />
      <path d="M9 5c10-3 19 3 31 0v13c-12 3-21-3-31 0Z" fill="#facc15" />
      <path d="M9 18c10-3 19 3 31 0v13c-12 3-21-3-31 0Z" fill="#dc2626" />
    </g>
  ),
  gudi: () => (
    <g>
      <path d="M17 3v43" stroke="#92400e" strokeWidth="3" strokeLinecap="round" />
      <path d="M17 11c9-2 15 2 25 0l-4 11c4 2 6 6 5 10-9 2-15-2-26 0Z" fill="#f59e0b" />
      <path d="M17 11c9-2 15 2 25 0" stroke="#dc2626" strokeWidth="3" fill="none" />
      <path d="M12 7c-1-5 11-5 10 0-.5 2-2 3-5 3s-4.500-1-5-3Z" fill="#cbd5e1" />
      <path d="M17 33c4 2 8 2 12 0" stroke="#fb7185" strokeWidth="3" strokeDasharray="1 4" strokeLinecap="round" fill="none" />
    </g>
  ),
  gada: () => (
    <g>
      <path d="M24 22V45" stroke="#b45309" strokeWidth="5.5" strokeLinecap="round" />
      <circle cx="24" cy="13" r="11" fill="#f59e0b" />
      <circle cx="24" cy="13" r="6" fill="#fbbf24" />
      {[[24, 2], [34, 8], [14, 8], [35, 18], [13, 18]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="2" fill="#b45309" />)}
      <path d="M20 30h8M20 35h8" stroke="#dc2626" strokeWidth="2.2" />
    </g>
  ),
  cross: () => (
    <g>
      <circle cx="24" cy="22" r="21" fill="#fde68a" opacity=".35" />
      <path d="M20 3h8v14h14v8H28v21h-8V25H6v-8h14Z" fill="#92400e" />
      <path d="M22 5v40M8 20h32" stroke="#b45309" strokeWidth="1" opacity=".6" />
    </g>
  ),
  lily: () => (
    <g>
      <path d="M24 46C23 38 24 33 24 28" stroke="#15803d" strokeWidth="2.6" fill="none" />
      {[0, 60, 120, 180, 240, 300].map((r) => <path key={r} d="M24 26C19 17 21 8 24 3c3 5 5 14 0 23Z" fill="#fff" stroke="#e2e8f0" strokeWidth=".8" transform={`rotate(${r} 24 26)`} />)}
      <path d="M24 26V13M24 26l-6-11M24 26l6-11" stroke="#fde68a" strokeWidth="1.6" />
      <circle cx="24" cy="13" r="1.6" fill="#f59e0b" /><circle cx="18" cy="15" r="1.4" fill="#f59e0b" /><circle cx="30" cy="15" r="1.4" fill="#f59e0b" />
    </g>
  ),
  pumpkin: () => (
    <g>
      <ellipse cx="14" cy="29" rx="10" ry="14" fill="#ea580c" />
      <ellipse cx="34" cy="29" rx="10" ry="14" fill="#ea580c" />
      <ellipse cx="24" cy="29" rx="10.5" ry="15" fill="#f97316" />
      <path d="M24 14v30M18 16c-3 8-3 20 0 27M30 16c3 8 3 20 0 27" stroke="#c2410c" strokeWidth="1.2" fill="none" />
      <path d="M24 15c0-5 1-8 4-10" stroke="#365314" strokeWidth="3.4" strokeLinecap="round" fill="none" />
    </g>
  ),
  jackolantern: () => (
    <g>
      <ellipse cx="14" cy="28" rx="10" ry="14" fill="#c2410c" />
      <ellipse cx="34" cy="28" rx="10" ry="14" fill="#c2410c" />
      <ellipse cx="24" cy="28" rx="11" ry="15" fill="#f97316" />
      <path d="M24 13c0-4 1-7 4-9" stroke="#365314" strokeWidth="3.4" strokeLinecap="round" fill="none" />
      <path d="M13 24l5 3-5 1ZM35 24l-5 3 5 1Z" fill="#fde047" />
      <path d="M24 28l-2.600 4h5.200ZM13 35c4 5 18 5 22 0l-3 1-3 3-3-3-3 3-3-3Z" fill="#fde047" />
    </g>
  ),
  bat: () => (
    <g>
      <path d="M24 18l-3-6 2 3 1-3 1 3 2-3-3 6Z" fill="#111827" />
      <path d="M21 22C15 14 7 12 2 15c3 2 3 6 3 10 3-3 6-2 8 1 2-3 5-3 8 0Z" fill="#111827" stroke="#7c3aed" strokeWidth=".8" />
      <path d="M27 22c6-8 14-10 19-7-3 2-3 6-3 10-3-3-6-2-8 1-2-3-5-3-8 0Z" fill="#111827" stroke="#7c3aed" strokeWidth=".8" />
      <ellipse cx="24" cy="25" rx="4" ry="7" fill="#1f2937" stroke="#7c3aed" strokeWidth=".8" />
      <circle cx="22.500" cy="22" r="1" fill="#fde047" /><circle cx="25.500" cy="22" r="1" fill="#fde047" />
    </g>
  ),
  ghost: () => (
    <g>
      <path d="M9 42V21a15 15 0 0 1 30 0v21l-5-4-5 4-5-4-5 4-5-4Z" fill="#f8fafc" />
      <ellipse cx="18" cy="21" rx="2.800" ry="3.600" fill="#1e293b" /><ellipse cx="30" cy="21" rx="2.800" ry="3.600" fill="#1e293b" />
      <ellipse cx="24" cy="30" rx="3.200" ry="4" fill="#1e293b" />
      <circle cx="13" cy="27" r="2.200" fill="#fbcfe8" opacity=".8" /><circle cx="35" cy="27" r="2.200" fill="#fbcfe8" opacity=".8" />
    </g>
  ),
  web: () => (
    <g>
      <g stroke="#e5e7eb" strokeWidth="1.200" fill="none">
        <path d="M2 2 46 46M2 2 46 22M2 2 22 46M2 2 46 2M2 2 2 46" />
        <path d="M12 2c0 6-4 10-10 10M24 2c0 12-10 22-22 22M36 2c0 18-16 34-34 34M46 2c0 24-20 44-44 44" />
      </g>
      <circle cx="32" cy="32" r="3" fill="#111827" />
      <path d="M32 32 22 22" stroke="#111827" strokeWidth="1" />
    </g>
  ),
  leaf: () => (
    <g>
      <path d="M24 45V31" stroke="#78350f" strokeWidth="3" strokeLinecap="round" />
      <path d="M24 33c-7 2-14-2-17-8 4-1 5-3 4-7 4 1 7 0 8-4 2 3 4 5 5 6 1-1 3-3 5-6 1 4 4 5 8 4-1 4 0 6 4 7-3 6-10 10-17 8Z" fill="#ea580c" />
      <path d="M24 33V16M24 27l-7-6M24 27l7-6" stroke="#fdba74" strokeWidth="1.2" fill="none" />
    </g>
  ),
  tree: () => (
    <g>
      <rect x="21" y="38" width="6" height="7" fill="#78350f" />
      <path d="M24 6 11 20h6L7 31h8L4 42h40L33 31h8L31 20h6Z" fill="#15803d" />
      <path d="M24 6 14 18l5 1-8 11 7 0-9 10" stroke="#16a34a" strokeWidth="3" fill="none" opacity=".6" />
      <path d="M24 0l1.800 3.800 4.200.6-3 3 .7 4.200L24 9.600l-3.700 2 .7-4.200-3-3 4.200-.6Z" fill="#fde047" />
      <circle cx="19" cy="24" r="2.200" fill="#ef4444" /><circle cx="29" cy="30" r="2.200" fill="#fde047" /><circle cx="16" cy="36" r="2.200" fill="#38bdf8" /><circle cx="31" cy="20" r="2" fill="#f472b6" /><circle cx="26" cy="38" r="2" fill="#ef4444" />
    </g>
  ),
  snowflake: () => (
    <g stroke="#e0f2fe" strokeWidth="2.400" strokeLinecap="round" fill="none">
      <path d="M24 3v42M5.800 13.500l36.400 21M5.800 34.500l36.400-21" />
      <path d="M24 9l-4-4M24 9l4-4M24 39l-4 4M24 39l4 4M10 17l-5.500-1.500M10 17l1.500-5.500M38 31l5.500 1.500M38 31l-1.500 5.500M10 31l-5.500 1.500M10 31l1.500 5.500M38 17l5.500-1.500M38 17l-1.500-5.500" strokeWidth="2" />
    </g>
  ),
  bauble: () => (
    <g>
      <rect x="20" y="3" width="8" height="6" rx="1.500" fill="#fbbf24" />
      <path d="M24 3V1" stroke="#fde68a" strokeWidth="2" />
      <circle cx="24" cy="27" r="17" fill="#dc2626" />
      <path d="M8 24c10 5 22 5 32 0" stroke="#fde047" strokeWidth="3" fill="none" />
      <ellipse cx="17" cy="19" rx="4.500" ry="7" fill="#fff" opacity=".35" transform="rotate(25 17 19)" />
    </g>
  ),
  gift: () => (
    <g>
      <rect x="5" y="20" width="38" height="24" rx="2" fill="#dc2626" />
      <rect x="3" y="14" width="42" height="9" rx="2" fill="#ef4444" />
      <rect x="21" y="14" width="6" height="30" fill="#fde047" />
      <path d="M24 14c-8-1-12-5-9-9 4-2 8 3 9 9ZM24 14c8-1 12-5 9-9-4-2-8 3-9 9Z" fill="#fde047" stroke="#ca8a04" strokeWidth="1" />
    </g>
  ),
  star: () => (
    <g>
      <path d="M24 3l5.800 12.500 13.700 1.600-10.200 9.300 2.800 13.600L24 32.800 11.900 40l2.800-13.600L4.500 17.100l13.700-1.600Z" fill="#fde047" stroke="#f59e0b" strokeWidth="1.500" strokeLinejoin="round" />
    </g>
  ),
  sparkle: () => (
    <g>
      <path d="M24 2c1.500 11 3 18 20 22-17 4-18.500 11-20 22C22.500 35 21 28 4 24 21 20 22.500 13 24 2Z" fill="#fde047" />
      <path d="M38 6c.6 3.500 1.500 5 5 6-3.500 1-4.400 2.500-5 6-.6-3.500-1.500-5-5-6 3.500-1 4.400-2.500 5-6Z" fill="#fff" opacity=".9" />
    </g>
  ),
  candycane: () => (
    <g>
      <path d="M16 45V16a9 9 0 0 1 18 0" fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" />
      <path d="M16 45V16a9 9 0 0 1 18 0" fill="none" stroke="#dc2626" strokeWidth="7" strokeDasharray="4 5" />
    </g>
  ),
  balloons: () => (
    <g>
      <path d="M14 28c4 8 8 14 10 18M34 26c-4 10-8 16-10 20M24 29v17" stroke="#e2e8f0" strokeWidth="1.200" fill="none" />
      <ellipse cx="14" cy="17" rx="9" ry="11" fill="#ef4444" />
      <ellipse cx="34" cy="16" rx="9" ry="11" fill="#3b82f6" />
      <ellipse cx="24" cy="21" rx="9" ry="11.500" fill="#facc15" />
      <ellipse cx="11" cy="12" rx="2.200" ry="4" fill="#fff" opacity=".45" /><ellipse cx="31" cy="11" rx="2.200" ry="4" fill="#fff" opacity=".45" /><ellipse cx="21" cy="15" rx="2.200" ry="4" fill="#fff" opacity=".45" />
    </g>
  ),
  cake: () => (
    <g>
      <rect x="4" y="32" width="40" height="11" rx="3" fill="#f9a8d4" />
      <rect x="9" y="21" width="30" height="12" rx="3" fill="#fbcfe8" />
      <path d="M9 24c3 3 5 0 8 3s5 0 8 3 5 0 8 3 4-1 6-3v-6H9Z" fill="#fff" />
      <path d="M12 38h24" stroke="#ec4899" strokeWidth="2" strokeDasharray="2 4" strokeLinecap="round" />
      {[17, 24, 31].map((x, i) => <g key={x}><rect x={x - 1.500} y="12" width="3" height="9" rx="1" fill={["#38bdf8", "#facc15", "#a78bfa"][i]} />{flame(x, 12, 0.6)}</g>)}
      <circle cx="24" cy="30" r="2.400" fill="#dc2626" />
    </g>
  ),
  popper: () => (
    <g>
      <path d="M5 44 14 17l17 17Z" fill="#fbbf24" />
      <path d="M8 37l17 4M11 28l16 11" stroke="#ef4444" strokeWidth="2.400" />
      <path d="M17 12c0-6 6-8 6-4M26 18c4-4 9-3 10 1M32 28c5 1 9-1 10-5" fill="none" stroke="#ec4899" strokeWidth="2" strokeLinecap="round" />
      <circle cx="22" cy="6" r="2" fill="#3b82f6" /><circle cx="35" cy="13" r="2.200" fill="#22c55e" /><circle cx="41" cy="34" r="2" fill="#f97316" /><rect x="37" y="5" width="4" height="4" fill="#a855f7" transform="rotate(30 39 7)" />
    </g>
  ),
  streamers: () => (
    <g fill="none" strokeWidth="3.600" strokeLinecap="round">
      <path d="M6 4c8 12-8 14 0 26s-4 12 2 16" stroke="#ec4899" />
      <path d="M20 3c6 10-6 14 0 24s-2 12 2 18" stroke="#3b82f6" />
      <path d="M34 4c-6 12 8 14 2 24s6 12 2 17" stroke="#facc15" />
      <path d="M44 6c-4 8 4 12 0 20" stroke="#22c55e" />
    </g>
  ),
  firework: () => (
    <g>
      <path d={rays(12, 6, 19)} stroke="#fde047" strokeWidth="2.600" strokeLinecap="round" />
      <path d={rays(12, 6, 13).replace(/M/g, "M")} stroke="#f472b6" strokeWidth="2" strokeLinecap="round" transform="rotate(15 24 24)" />
      {Array.from({ length: 12 }, (_, i) => <circle key={i} cx={24 + Math.cos((i / 12) * 6.283) * 21} cy={24 + Math.sin((i / 12) * 6.283) * 21} r="1.800" fill={i % 2 ? "#fb923c" : "#fff"} />)}
      <circle cx="24" cy="24" r="3.400" fill="#fff" />
    </g>
  ),
  hibiscus: () => (
    <g>
      {[0, 72, 144, 216, 288].map((r) => <path key={r} d="M24 24C14 22 12 8 24 3c12 5 10 19 0 21Z" fill="#dc2626" transform={`rotate(${r} 24 24)`} />)}
      {[0, 72, 144, 216, 288].map((r) => <path key={r} d="M24 24c-3-4-3-9 0-13" stroke="#fca5a5" strokeWidth="1.200" fill="none" transform={`rotate(${r} 24 24)`} />)}
      <path d="M24 24l7-12" stroke="#fde047" strokeWidth="2" strokeLinecap="round" /><circle cx="31" cy="12" r="2.400" fill="#f59e0b" />
      <circle cx="24" cy="24" r="3" fill="#7f1d1d" />
    </g>
  ),
  tools: () => (
    <g>
      <path d="M8 40 30 18" stroke="#94a3b8" strokeWidth="5.500" strokeLinecap="round" />
      <path d="M36 4a8 8 0 0 0-9 11l-1 1 5 5 1-1a8 8 0 0 0 11-9l-5 4-4-4 4-5Z" fill="#cbd5e1" />
      <circle cx="19" cy="31" r="9" fill="none" stroke="#f59e0b" strokeWidth="4.500" strokeDasharray="3.200 2.600" />
      <circle cx="19" cy="31" r="5.500" fill="#fbbf24" /><circle cx="19" cy="31" r="2.200" fill="#92400e" />
    </g>
  ),
  garland: () => (
    <g>
      <path d="M3 8c10 32 32 32 42 0" fill="none" stroke="#16a34a" strokeWidth="1.600" />
      {Array.from({ length: 9 }, (_, i) => {
        const t = (i + 0.5) / 9;
        const x = 3 + t * 42;
        const y = 8 + Math.sin(t * Math.PI) * 25;
        return <circle key={i} cx={x} cy={y} r="4" fill={i % 2 ? "#f59e0b" : "#fb923c"} />;
      })}
    </g>
  ),
  modak: () => (
    <g>
      <path d="M24 4c3 9 6 11 14 17 5 4 4 12-2 18-4 4-8 6-12 6s-8-2-12-6C6 33 5 25 10 21c8-6 11-8 14-17Z" fill="#fde68a" />
      <path d="M24 10v34M17 18c-3 8-3 18 1 25M31 18c3 8 3 18-1 25" stroke="#f59e0b" strokeWidth="1.400" fill="none" />
      <circle cx="24" cy="6" r="2.200" fill="#fbbf24" />
    </g>
  ),
  ganesha: () => (
    <g>
      <path d="M9 8h30l-4 9H13Z" fill="#fbbf24" /><path d="M24 2l4 6h-8Z" fill="#fde047" />
      <ellipse cx="9" cy="24" rx="7" ry="10" fill="#fb923c" /><ellipse cx="39" cy="24" rx="7" ry="10" fill="#fb923c" />
      <ellipse cx="24" cy="23" rx="12" ry="12.500" fill="#f97316" />
      <path d="M21 22c-3 11 1 20 6 22 4 0 5-3 3-5-2 0-4-2-4-5 0-5 1-10 1-12Z" fill="#fb923c" stroke="#ea580c" strokeWidth="1.200" />
      <circle cx="19" cy="19" r="1.600" fill="#1e293b" /><circle cx="29" cy="19" r="1.600" fill="#1e293b" />
      <path d="M24 11v5" stroke="#dc2626" strokeWidth="2.400" strokeLinecap="round" />
      <path d="M16 27c-1 4 0 8 3 9M32 27c1 4 0 8-3 9" stroke="#fff" strokeWidth="2.400" strokeLinecap="round" fill="none" />
    </g>
  ),
  cornucopia: () => (
    <g>
      <path d="M4 12c14-6 32 2 40 18-8 10-26 10-34 0-6-6-8-12-6-18Z" fill="#b45309" />
      <path d="M4 12c-2 6 0 12 6 18" stroke="#92400e" strokeWidth="2" fill="none" />
      <path d="M12 16c10-2 20 2 26 12" stroke="#d97706" strokeWidth="2" fill="none" />
      <circle cx="32" cy="32" r="6.500" fill="#f97316" /><circle cx="42" cy="26" r="5" fill="#dc2626" /><circle cx="26" cy="38" r="5" fill="#fbbf24" />
      {[[36, 40], [40, 37], [33, 44], [38, 44]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="2.800" fill="#7c3aed" />)}
      <path d="M44 26c0-5 2-8 3-9" stroke="#365314" strokeWidth="2" fill="none" />
    </g>
  ),
  wheat: () => (
    <g>
      <path d="M24 46V10" stroke="#a16207" strokeWidth="2" />
      {[8, 14, 20, 26, 32].map((y) => <g key={y}><ellipse cx="19" cy={y + 2} rx="3" ry="5.500" fill="#fbbf24" transform={`rotate(-30 19 ${y + 2})`} /><ellipse cx="29" cy={y + 2} rx="3" ry="5.500" fill="#f59e0b" transform={`rotate(30 29 ${y + 2})`} /></g>)}
      <ellipse cx="24" cy="6" rx="3" ry="6" fill="#fbbf24" />
    </g>
  ),
  footprints: () => (
    <g fill="#dc2626">
      <ellipse cx="14" cy="30" rx="5.500" ry="9" transform="rotate(-10 14 30)" /><ellipse cx="34" cy="20" rx="5.500" ry="9" transform="rotate(10 34 20)" />
      {[[8, 17], [12, 14], [16, 13], [20, 14], [24, 17]].map(([x, y], i) => <circle key={i} cx={x + 0.5} cy={y} r="1.700" />)}
      {[[29, 5], [33, 3], [37, 3], [41, 5], [45, 8]].map(([x, y], i) => <circle key={i} cx={x - 1} cy={y} r="1.700" />)}
    </g>
  ),
  mask: () => (
    <g>
      <ellipse cx="24" cy="29" rx="13" ry="15" fill="#16a34a" />
      <path d="M8 22c0-14 32-14 32 0Z" fill="#dc2626" />
      <path d="M11 14c3-9 23-9 26 0" fill="none" stroke="#fbbf24" strokeWidth="3.400" />
      <circle cx="24" cy="8" r="3" fill="#fbbf24" /><circle cx="15" cy="13" r="2" fill="#38bdf8" /><circle cx="33" cy="13" r="2" fill="#38bdf8" />
      <ellipse cx="18" cy="27" rx="4.500" ry="2.800" fill="#fff" stroke="#111827" strokeWidth="1.500" /><ellipse cx="30" cy="27" rx="4.500" ry="2.800" fill="#fff" stroke="#111827" strokeWidth="1.500" />
      <circle cx="18" cy="27" r="1.500" fill="#111827" /><circle cx="30" cy="27" r="1.500" fill="#111827" />
      <path d="M19 38c3 3 7 3 10 0" stroke="#dc2626" strokeWidth="3.200" strokeLinecap="round" fill="none" />
      <path d="M11 38c5 9 21 9 26 0" stroke="#fff" strokeWidth="3" fill="none" />
    </g>
  ),
  bananaleaf: () => (
    <g>
      <path d="M4 40C6 16 22 4 44 6c-2 22-16 36-40 34Z" fill="#22c55e" />
      <path d="M4 40 40 8" stroke="#15803d" strokeWidth="2" />
      <path d="M12 33l-1-8M19 27l-1-9M26 21l-1-9M33 14l-1-6M14 34l8 1M21 28l8 1M28 22l8 0" stroke="#86efac" strokeWidth="1.200" />
    </g>
  ),
  fruitbowl: () => (
    <g>
      <circle cx="16" cy="19" r="8" fill="#fbbf24" /><circle cx="29" cy="17" r="8" fill="#f97316" />
      <path d="M33 22c4-3 9-2 11 2-3 5-8 5-11-2Z" fill="#fde047" />
      <ellipse cx="22" cy="14" rx="5" ry="8" fill="#84cc16" transform="rotate(20 22 14)" />
      <path d="M5 26h38c0 10-8 17-19 17S5 36 5 26Z" fill="#d97706" />
      <ellipse cx="24" cy="26" rx="19" ry="3.500" fill="#b45309" />
      <path d="M10 34c8 4 20 4 28 0" stroke="#fde68a" strokeWidth="1.600" strokeDasharray="2 3" fill="none" />
    </g>
  ),
  konna: () => (
    <g>
      <path d="M8 4c14 3 22 12 24 30" fill="none" stroke="#65a30d" strokeWidth="2" />
      {[[14, 10, 9], [22, 14, 8], [27, 21, 7.500], [29, 29, 7], [19, 18, 6], [24, 33, 6]].map(([x, y, r], i) => (
        <g key={i}>{[0, 72, 144, 216, 288].map((a) => <ellipse key={a} cx={x} cy={y - r * 0.38} rx={r * 0.26} ry={r * 0.48} fill="#fde047" transform={`rotate(${a} ${x} ${y})`} />)}<circle cx={x} cy={y} r={r * 0.2} fill="#d97706" /></g>
      ))}
    </g>
  ),
  arch: () => (
    <g>
      <path d="M7 45V23C7 3 41 3 41 23v22" fill="none" stroke="#f59e0b" strokeWidth="6" />
      <path d="M13 45V24C13 10 35 10 35 24v21" fill="#7c2d12" opacity=".55" />
      <path d="M7 45V23C7 3 41 3 41 23v22" fill="none" stroke="#fde68a" strokeWidth="1.600" strokeDasharray="1 5" strokeLinecap="round" />
      {Array.from({ length: 7 }, (_, i) => {
        const a = Math.PI + (i / 6) * Math.PI;
        return <circle key={i} cx={24 + Math.cos(a) * 17} cy={23 + Math.sin(a) * 17} r="2.200" fill={i % 2 ? "#fb923c" : "#fbbf24"} />;
      })}
    </g>
  ),
  gopuram: () => (
    <g>
      <path d="M22 2h4l1 5h-6Z" fill="#fde047" />
      {[0, 1, 2, 3, 4].map((i) => (
        <path key={i} d={`M${7 + i * 3} ${38 - i * 7}h${34 - i * 6}l-2-7h-${30 - i * 6}Z`} fill={["#b91c1c", "#dc2626", "#ef4444", "#f87171", "#fca5a5"][i]} />
      ))}
      <rect x="7" y="38" width="34" height="8" fill="#92400e" /><rect x="19" y="39" width="10" height="7" rx="4" fill="#451a03" />
      <path d="M10 22h28M12 28h24M14 34h20" stroke="#fde68a" strokeWidth="1.200" />
    </g>
  ),
  toran: () => (
    <g>
      <path d="M2 6c10 8 34 8 44 0" stroke="#15803d" strokeWidth="2" fill="none" />
      {[[8, 11], [16, 14], [24, 15], [32, 14], [40, 11]].map(([x, y], i) => <path key={i} d={`M${x} ${y}c-3 4-3 9 0 13 3-4 3-9 0-13Z`} fill="#16a34a" />)}
      {[[12, 12.500], [20, 14.500], [28, 14.500], [36, 12.500]].map(([x, y], i) => <circle key={i} cx={x} cy={y + 2} r="3" fill={i % 2 ? "#f59e0b" : "#fb923c"} />)}
    </g>
  ),
  lantern: () => (
    <g>
      <path d="M24 0v6" stroke="#fde68a" strokeWidth="2" />
      <path d="M15 6h18l7 14-7 14H15L8 20Z" fill="#f59e0b" />
      <path d="M15 6 24 20 33 6M24 20 15 34M24 20 33 34" stroke="#b45309" strokeWidth="1.400" fill="none" />
      <path d="M24 6v28" stroke="#b45309" strokeWidth="1.400" />
      <circle cx="24" cy="20" r="5" fill="#fef3c7" opacity=".9" />
      <path d="M24 34v5M21 39l3 8 3-8Z" fill="#dc2626" stroke="#dc2626" strokeWidth="1.400" />
    </g>
  ),
  mountain: () => (
    <g>
      <path d="M1 43 18 12l9 13 6-8 14 26Z" fill="#92400e" />
      <path d="M18 12l-5 9 5-3 3 4Z" fill="#fde68a" opacity=".7" />
      {[[14, 36], [22, 38], [30, 34], [38, 38]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="2.200" fill={["#fb923c", "#f472b6", "#fde047", "#fff"][i]} />)}
      <path d="M33 17v-8l7 3.500Z" fill="#f97316" />
    </g>
  ),
  bird: () => (
    <g>
      <path d="M3 26c7-9 14-8 21 0 7-8 14-9 21 0-6-3-12-1-21 8C15 25 9 23 3 26Z" fill="#fff" />
      <path d="M24 26v8" stroke="#e2e8f0" strokeWidth="2" strokeLinecap="round" />
    </g>
  ),
  popcorn: () => (
    <g>
      {[[14, 17, 6], [24, 12, 7], [34, 17, 6], [19, 22, 6], [29, 22, 6]].map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} fill={i % 2 ? "#fff" : "#fef3c7"} />)}
      <circle cx="24" cy="10" r="2" fill="#fbbf24" /><circle cx="14" cy="16" r="1.600" fill="#fbbf24" />
      <path d="M9 24h30l-4 20H13Z" fill="#dc2626" />
      <path d="M15 24l1 20M24 24v20M33 24l-1 20" stroke="#fff" strokeWidth="2.600" />
    </g>
  ),
  sweet: () => (
    <g>
      <ellipse cx="24" cy="38" rx="21" ry="6" fill="#16a34a" />
      {[[13, 28], [24, 24], [35, 28], [18, 18], [30, 18]].map(([x, y], i) => (
        <g key={i}><circle cx={x} cy={y} r="7.500" fill="#f97316" /><circle cx={x - 2} cy={y - 2} r="1" fill="#fde68a" /><circle cx={x + 2} cy={y + 2} r="1" fill="#fde68a" /><circle cx={x + 2} cy={y - 3} r="1" fill="#fde68a" /></g>
      ))}
    </g>
  ),
  kheer: () => (
    <g>
      <path d="M13 12c-3-4 3-6 0-10M24 11c-3-4 3-6 0-10M35 12c-3-4 3-6 0-10" stroke="#e2e8f0" strokeWidth="2" strokeLinecap="round" fill="none" opacity=".8" />
      <path d="M4 22h40c0 12-8 21-20 21S4 34 4 22Z" fill="#e2e8f0" />
      <ellipse cx="24" cy="22" rx="20" ry="4" fill="#fffbeb" />
      <path d="M8 22c4 2 28 2 32 0" stroke="#fde68a" strokeWidth="2" fill="none" />
      <circle cx="18" cy="21" r="1.200" fill="#f59e0b" /><circle cx="26" cy="22" r="1.200" fill="#92400e" /><circle cx="31" cy="21" r="1.200" fill="#f59e0b" />
    </g>
  ),
  boat: () => (
    <g>
      <path d="M24 3v28" stroke="#78350f" strokeWidth="2.400" />
      <path d="M26 5c8 5 11 14 12 22H26Z" fill="#fff" /><path d="M22 10c-5 5-8 11-9 17h9Z" fill="#fde68a" />
      <path d="M4 31h40l-6 11H11Z" fill="#b45309" />
      <path d="M2 44c6-4 10-4 14 0s8 4 14 0 10-4 16 0" stroke="#38bdf8" strokeWidth="3" fill="none" strokeLinecap="round" />
    </g>
  ),
  wave: () => (
    <g fill="none" strokeLinecap="round" strokeWidth="4">
      <path d="M2 14c6-6 10-6 14 0s8 6 14 0 10-6 16 0" stroke="#7dd3fc" />
      <path d="M2 26c6-6 10-6 14 0s8 6 14 0 10-6 16 0" stroke="#38bdf8" />
      <path d="M2 38c6-6 10-6 14 0s8 6 14 0 10-6 16 0" stroke="#0ea5e9" />
    </g>
  ),
  rath: () => (
    <g>
      <path d="M24 2v6" stroke="#78350f" strokeWidth="2" /><path d="M24 2l9 3-9 3Z" fill="#f97316" />
      <path d="M13 17 24 8l11 9Z" fill="#dc2626" /><rect x="11" y="17" width="26" height="6" fill="#fbbf24" />
      <rect x="9" y="23" width="30" height="12" fill="#ef4444" /><path d="M9 29h30" stroke="#fde68a" strokeWidth="2" />
      <rect x="6" y="35" width="36" height="4" rx="1" fill="#92400e" />
      {[14, 34].map((x) => <g key={x}><circle cx={x} cy="40" r="6.500" fill="#92400e" stroke="#fbbf24" strokeWidth="1.600" /><path d={rays(8, 1.500, 6, x, 40)} stroke="#fbbf24" strokeWidth="1.200" /></g>)}
    </g>
  ),
  elephant: () => (
    <g>
      <rect x="9" y="19" width="26" height="18" rx="9" fill="#6b7280" />
      <path d="M9 21h26v6H9Z" fill="#dc2626" /><path d="M9 27h26" stroke="#fbbf24" strokeWidth="2" strokeDasharray="3 2" />
      <path d="M31 15c0-6 6-10 11-8 4 2 5 7 3 11-1 5-1 11 1 17-3 1-5 0-6-3-1-4-1-8-3-11Z" fill="#6b7280" />
      <path d="M36 11l6-2c0 4-2 6-6 6Z" fill="#9ca3af" />
      <path d="M40 18c1 6 1 10 4 14" stroke="#fde68a" strokeWidth="2.400" strokeLinecap="round" fill="none" />
      <path d="M39 10l2 4" stroke="#fbbf24" strokeWidth="2" />
      <rect x="12" y="35" width="6" height="10" rx="2.500" fill="#4b5563" /><rect x="26" y="35" width="6" height="10" rx="2.500" fill="#4b5563" />
      <circle cx="42" cy="12" r="1.200" fill="#111827" />
    </g>
  ),
  parasol: () => (
    <g>
      <path d="M24 12v33" stroke="#92400e" strokeWidth="2.600" strokeLinecap="round" />
      <path d="M3 24C5 12 14 6 24 6s19 6 21 18Z" fill="#dc2626" />
      <path d="M3 24C6 14 12 8 17 7l-3 17ZM24 6l-4 18h8ZM31 7c5 1 11 7 14 17H34Z" fill="#fbbf24" />
      <path d="M3 24c3 3 6 3 8 0s6 3 8 0 6 3 8 0 6 3 8 0 6 3 8 0" stroke="#fde047" strokeWidth="2" fill="#dc2626" />
      <circle cx="24" cy="5" r="2.200" fill="#fde047" />
    </g>
  ),
  dhol: () => (
    <g>
      <path d="M8 12c-2 8-2 16 0 24l32 0c2-8 2-16 0-24Z" fill="#b91c1c" />
      <ellipse cx="8" cy="24" rx="4" ry="12" fill="#fde68a" /><ellipse cx="40" cy="24" rx="4" ry="12" fill="#fde68a" />
      <path d="M12 12l6 24M20 12l6 24M28 12l6 24M36 12 40 30M12 36l6-24M20 36l6-24M28 36l6-24" stroke="#fbbf24" strokeWidth="1.600" />
      <path d="M22 4 28 12M30 3l-3 9" stroke="#78350f" strokeWidth="2.400" strokeLinecap="round" />
    </g>
  ),
  dhunuchi: () => (
    <g>
      <path d="M17 10c-4-5 3-6 0-10M24 12c-4-5 4-6 0-11M31 10c-3-5 3-6 0-10" stroke="#e2e8f0" strokeWidth="2" strokeLinecap="round" fill="none" opacity=".85" />
      <path d="M8 18h32c0 8-6 12-16 12S8 26 8 18Z" fill="#b45309" />
      <ellipse cx="24" cy="18" rx="16" ry="3.500" fill="#92400e" />
      <circle cx="24" cy="17" r="3" fill="#f97316" />
      <rect x="21" y="30" width="6" height="8" fill="#92400e" /><path d="M12 44h24l-4-6H16Z" fill="#b45309" />
    </g>
  ),
  dandiya: () => (
    <g>
      <path d="M8 6 38 44" stroke="#dc2626" strokeWidth="5.500" strokeLinecap="round" />
      <path d="M40 6 10 44" stroke="#3b82f6" strokeWidth="5.500" strokeLinecap="round" />
      <path d="M8 6 38 44" stroke="#fde047" strokeWidth="5.500" strokeDasharray="2.600 6" />
      <path d="M40 6 10 44" stroke="#fde047" strokeWidth="5.500" strokeDasharray="2.600 6" />
      <circle cx="8" cy="6" r="3" fill="#fbbf24" /><circle cx="40" cy="6" r="3" fill="#fbbf24" />
    </g>
  ),
  garbapot: () => (
    <g>
      <circle cx="24" cy="22" r="16" fill="#fde68a" opacity=".22" />
      <path d="M13 12h22l4 12c0 12-7 20-15 20S9 36 9 24Z" fill="#c2410c" />
      <path d="M15 12c0-3 18-3 18 0v3H15Z" fill="#9a3412" />
      {[[17, 22], [24, 20], [31, 22], [20, 29], [28, 29], [24, 36]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="2.600" fill="#fde047" />)}
      <path d="M11 17c8 3 18 3 26 0" stroke="#ec4899" strokeWidth="2.400" fill="none" strokeDasharray="3 2" />
      {flame(24, 8, 0.8)}
    </g>
  ),
  bonam: () => (
    <g>
      {flame(24, 7, 0.9)}
      <path d="M16 12h16l-2 5H18Z" fill="#fbbf24" />
      <path d="M13 18h22l5 10c1 10-6 17-16 17S7 38 8 28Z" fill="#ea580c" />
      <path d="M8 29c10 5 22 5 32 0" stroke="#fde68a" strokeWidth="3" strokeDasharray="3 2" fill="none" />
      <path d="M12 21c-5-1-8 2-9 6 5 1 8-2 9-6ZM36 21c5-1 8 2 9 6-5 1-8-2-9-6Z" fill="#16a34a" />
      <circle cx="24" cy="36" r="3" fill="#dc2626" />
    </g>
  ),
  floralpot: () => (
    <g>
      <path d="M24 2c-4 8-10 14-12 22 4 3 20 3 24 0-2-8-8-14-12-22Z" fill="#fff" />
      <path d="M24 5c-3 7-7 11-8 17M24 5c3 7 7 11 8 17" stroke="#fde047" strokeWidth="1.600" fill="none" />
      {[[24, 12], [20, 17], [28, 17], [17, 22], [24, 21], [31, 22]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="2.800" fill={i % 2 ? "#f59e0b" : "#fb923c"} />)}
      <path d="M12 24h24l-3 18c-1 3-5 4-9 4s-8-1-9-4Z" fill="#c2410c" />
      <path d="M13 30h22" stroke="#fde68a" strokeWidth="2" strokeDasharray="3 2" />
    </g>
  ),
  sword: () => (
    <g>
      <path d="M24 2 29 27H19Z" fill="#e2e8f0" /><path d="M24 4v22" stroke="#94a3b8" strokeWidth="1.400" />
      <path d="M13 28h22v4H13Z" fill="#fbbf24" /><path d="M24 32v10" stroke="#92400e" strokeWidth="5" />
      <circle cx="24" cy="45" r="2.800" fill="#dc2626" />
    </g>
  ),
  coconut: () => (
    <g>
      <circle cx="24" cy="26" r="17" fill="#92400e" />
      <path d="M12 20c5-8 19-10 25-1" stroke="#b45309" strokeWidth="2" fill="none" />
      <circle cx="19" cy="25" r="2.400" fill="#451a03" /><circle cx="29" cy="25" r="2.400" fill="#451a03" /><circle cx="24" cy="32" r="2.400" fill="#451a03" />
      <path d="M24 9c-1-3 0-6 4-7-1 4-2 5-4 7Z" fill="#16a34a" />
    </g>
  ),
  mala: () => (
    <g>
      {Array.from({ length: 16 }, (_, i) => {
        const a = (i / 16) * Math.PI * 2;
        return <circle key={i} cx={24 + Math.cos(a) * 15} cy={21 + Math.sin(a) * 15} r="3.200" fill={i % 4 === 0 ? "#fbbf24" : "#1e293b"} stroke="#64748b" strokeWidth=".8" />;
      })}
      <path d="M24 36v6" stroke="#fbbf24" strokeWidth="2" />
      <path d="M24 42l-4 4h8Z" fill="#fbbf24" />
    </g>
  ),
  firering: () => (
    <g>
      {Array.from({ length: 12 }, (_, i) => <path key={i} d="M24 3c3 4 4 6 4 8a4 4 0 0 1-8 0c0-2 1-4 4-8Z" fill={i % 2 ? "#f97316" : "#fbbf24"} transform={`rotate(${i * 30} 24 24)`} />)}
      <circle cx="24" cy="24" r="14" fill="none" stroke="#fde68a" strokeWidth="1.600" />
      <circle cx="24" cy="15" r="3" fill="#fde68a" /><path d="M24 18v10M24 22l-7-3M24 22l8 5M24 28l-6 8M24 28l6 6" stroke="#fde68a" strokeWidth="2.200" strokeLinecap="round" />
    </g>
  ),
  kavadi: () => (
    <g>
      <path d="M5 42a19 19 0 0 1 38 0" fill="none" stroke="#f59e0b" strokeWidth="4" />
      <path d="M3 42h42" stroke="#92400e" strokeWidth="4" strokeLinecap="round" />
      {[0, 1, 2, 3, 4].map((i) => {
        const a = Math.PI + (i / 4) * Math.PI;
        const x = 24 + Math.cos(a) * 19;
        const y = 42 + Math.sin(a) * 19;
        return <g key={i} transform={`rotate(${-90 + (i / 4) * 180} ${x} ${y})`}><ellipse cx={x} cy={y - 7} rx="4" ry="8" fill="#16a34a" /><ellipse cx={x} cy={y - 7} rx="2.400" ry="5" fill="#0ea5e9" /><circle cx={x} cy={y - 7} r="1.200" fill="#1e3a8a" /></g>;
      })}
      <path d="M24 42V30" stroke="#dc2626" strokeWidth="3" />
    </g>
  ),
  gamosa: () => (
    <g>
      <rect x="4" y="10" width="40" height="28" rx="1.500" fill="#fff" />
      <rect x="4" y="10" width="40" height="6" fill="#dc2626" /><rect x="4" y="32" width="40" height="6" fill="#dc2626" />
      {[10, 18, 26, 34, 42].map((x) => <path key={x} d={`M${x - 3} 24l3-4 3 4-3 4Z`} fill="#dc2626" />)}
      <path d="M4 38v6M10 38v5M16 38v6M22 38v5M28 38v6M34 38v5M40 38v6" stroke="#fff" strokeWidth="2" />
    </g>
  ),
  orchid: () => (
    <g>
      <path d="M24 46C23 36 24 30 24 24" stroke="#15803d" strokeWidth="2.400" fill="none" />
      {[0, 72, 144, 216, 288].map((r) => <ellipse key={r} cx="24" cy="12" rx="5" ry="10" fill="#fff" stroke="#e9d5ff" strokeWidth="1" transform={`rotate(${r} 24 24)`} />)}
      <path d="M17 26c0-8 14-8 14 0-3 6-11 6-14 0Z" fill="#c084fc" /><circle cx="24" cy="25" r="2.200" fill="#facc15" />
    </g>
  ),
  palace: () => (
    <g>
      <rect x="6" y="28" width="36" height="16" fill="#fef3c7" />
      <path d="M16 28V18a8 8 0 0 1 16 0v10Z" fill="#fde68a" />
      <path d="M17 18a7 7 0 0 1 14 0Z" fill="#f59e0b" /><path d="M24 4v6" stroke="#f59e0b" strokeWidth="2" /><circle cx="24" cy="3.500" r="2" fill="#fbbf24" />
      {[6, 36].map((x) => <g key={x}><rect x={x} y="22" width="6" height="8" fill="#fde68a" /><path d={`M${x} 22a3 3 0 0 1 6 0Z`} fill="#f59e0b" /></g>)}
      {[10, 17, 24, 31, 38].map((x) => <path key={x} d={`M${x - 2} 44v-7a2 2 0 0 1 4 0v7Z`} fill="#92400e" />)}
      <path d="M6 28h36" stroke="#f59e0b" strokeWidth="2" />
    </g>
  ),
  crown: () => (
    <g>
      <path d="M5 38 3 14l12 10 9-14 9 14 12-10-2 24Z" fill="#fbbf24" />
      <rect x="5" y="38" width="38" height="6" rx="1.500" fill="#d97706" />
      <circle cx="3" cy="13" r="2.600" fill="#dc2626" /><circle cx="24" cy="9" r="3" fill="#38bdf8" /><circle cx="45" cy="13" r="2.600" fill="#dc2626" />
      <circle cx="14" cy="41" r="1.800" fill="#dc2626" /><circle cx="24" cy="41" r="1.800" fill="#38bdf8" /><circle cx="34" cy="41" r="1.800" fill="#dc2626" />
    </g>
  ),
  nilavilakku: () => (
    <g>
      <path d="M24 24v14M18 44h12l-2-6H20Z" fill="#d97706" stroke="#d97706" strokeWidth="2" />
      <path d="M8 22h32l-4 5H12Z" fill="#fbbf24" />
      <path d="M14 14h20l-3 4H17Z" fill="#f59e0b" />
      {[10, 17, 24, 31, 38].map((x) => <g key={x}>{flame(x, 20, 0.7)}</g>)}
      {[18, 24, 30].map((x) => <g key={x}>{flame(x, 12, 0.7)}</g>)}
      {flame(24, 5, 0.8)}
    </g>
  ),
  paisley: () => (
    <g>
      <path d="M24 5c11 0 18 9 15 20-2 9-11 17-20 18 3-8 1-13-4-17 7 0 10-5 10-11 0-4-3-6-1-10Z" fill="#b45309" />
      <path d="M26 12c5 3 7 9 4 15-3 5-8 8-12 9" stroke="#fde68a" strokeWidth="2" fill="none" strokeDasharray="2 3" strokeLinecap="round" />
      <circle cx="27" cy="19" r="2.600" fill="#fde68a" />
    </g>
  ),
  cloud: () => (
    <g>
      <circle cx="16" cy="30" r="9" fill="#fff" /><circle cx="28" cy="24" r="12" fill="#fff" /><circle cx="38" cy="31" r="8" fill="#fff" />
      <rect x="9" y="30" width="36" height="9" rx="4.500" fill="#fff" />
      <circle cx="28" cy="24" r="12" fill="#e0f2fe" opacity=".5" />
    </g>
  ),
  sunrays: () => (
    <g>
      <path d={rays(11, 4, 24, 6, 6)} stroke="#fde68a" strokeWidth="3.200" strokeLinecap="round" opacity=".85" />
      <circle cx="6" cy="6" r="8" fill="#fde047" opacity=".7" />
    </g>
  ),
  turkey: () => (
    <g>
      {[-60, -30, 0, 30, 60].map((r, i) => <ellipse key={r} cx="24" cy="14" rx="5.500" ry="12" fill={["#b91c1c", "#ea580c", "#f59e0b", "#ea580c", "#b91c1c"][i]} transform={`rotate(${r} 24 28)`} />)}
      <ellipse cx="24" cy="31" rx="12" ry="10" fill="#92400e" />
      <circle cx="24" cy="22" r="6" fill="#a16207" />
      <circle cx="22" cy="21" r="1.200" fill="#111827" /><circle cx="26" cy="21" r="1.200" fill="#111827" />
      <path d="M24 23l-2 3h4Z" fill="#f59e0b" /><path d="M23 26c0 3 2 3 2 0Z" fill="#dc2626" />
      <path d="M20 41v4M28 41v4M17 45h6M25 45h6" stroke="#f59e0b" strokeWidth="2" strokeLinecap="round" />
    </g>
  ),
  mustard: () => (
    <g>
      <path d="M8 46C14 30 22 20 38 6" stroke="#65a30d" strokeWidth="2" fill="none" />
      {[[34, 9], [28, 14], [22, 19], [16, 28], [10, 36], [38, 16], [30, 24], [20, 33]].map(([x, y], i) => (
        <g key={i}>{[0, 90, 180, 270].map((a) => <circle key={a} cx={x + Math.cos((a * Math.PI) / 180) * 2.600} cy={y + Math.sin((a * Math.PI) / 180) * 2.600} r="2.200" fill="#facc15" />)}<circle cx={x} cy={y} r="1.400" fill="#ca8a04" /></g>
      ))}
    </g>
  ),
  butterfly: () => (
    <g>
      <path d="M24 24C14 6 2 10 6 22c2 6 10 6 18 2ZM24 24C34 6 46 10 42 22c-2 6-10 6-18 2Z" fill="#f59e0b" />
      <path d="M24 26C14 28 8 36 14 42c5 3 9-6 10-14ZM24 26c10 2 16 10 10 16-5 3-9-6-10-14Z" fill="#fb923c" />
      <circle cx="12" cy="18" r="2.400" fill="#fde047" /><circle cx="36" cy="18" r="2.400" fill="#fde047" />
      <rect x="23" y="16" width="2" height="22" rx="1" fill="#78350f" />
    </g>
  ),
};

export const MOTIF_IDS = Object.keys(MOTIFS);

export function Motif({ id, className, style }: { id: string; className?: string; style?: CSSProperties }) {
  const draw = MOTIFS[id] ?? MOTIFS.star;
  return (
    <svg viewBox="0 0 48 48" className={className} style={style} aria-hidden focusable="false">
      {draw()}
    </svg>
  );
}
