"use client";

import { motion } from "motion/react";
import { useId } from "react";

const EASE = [0.22, 1, 0.36, 1] as const;

/** Smooth path through points (Catmull-Rom turned into cubic Béziers). */
function smooth(points: [number, number][]): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M${points[0]![0]},${points[0]![1]}`;
  let d = `M${points[0]![0]},${points[0]![1]}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] ?? points[i]!;
    const p1 = points[i]!;
    const p2 = points[i + 1]!;
    const p3 = points[i + 2] ?? p2;
    const c1x = p1[0] + (p2[0] - p0[0]) / 6;
    const c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    const c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += ` C${c1x},${c1y} ${c2x},${c2y} ${p2[0]},${p2[1]}`;
  }
  return d;
}

function scale(values: number[], width: number, height: number, pad = 4): [number, number][] {
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const span = max - min || 1;
  const step = values.length > 1 ? (width - pad * 2) / (values.length - 1) : 0;
  return values.map((v, i) => [pad + i * step, height - pad - ((v - min) / span) * (height - pad * 2)]);
}

export function Sparkline({
  values,
  color,
  label,
}: {
  values: number[];
  color: string;
  label: string;
}) {
  const id = useId();
  const w = 150;
  const h = 56;
  const pts = scale(values.length ? values : [0, 0], w, h);
  const line = smooth(pts);
  const area = `${line} L${pts.at(-1)![0]},${h} L${pts[0]![0]},${h} Z`;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-14 w-full" role="img" aria-label={label}>
      <defs>
        <linearGradient id={`g${id}`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.28" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <motion.path
        d={area}
        fill={`url(#g${id})`}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.8, delay: 0.5 }}
      />
      <motion.path
        d={line}
        fill="none"
        stroke={color}
        strokeWidth={2.4}
        strokeLinecap="round"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 1.2, ease: EASE, delay: 0.2 }}
      />
    </svg>
  );
}

export type SeriesPoint = { label: string; value: number; note?: string; pending?: number };

/** The revenue chart: posted figures as a solid line, money still awaiting approval dashed. */
const rupees = (paisa: number) => `Rs ${new Intl.NumberFormat("en-PK").format(Math.round(paisa / 100))}`;

export function AreaChart({ points, ariaLabel }: { points: SeriesPoint[]; ariaLabel: string }) {
  const format = rupees;
  const id = useId();
  const w = 640;
  const h = 200;
  const base = h - 24;
  const last = points.length - 1;
  const pending = points[last]?.pending ?? 0;
  // The current month is drawn dashed when part of it is still awaiting approval: the solid
  // line stops at the last month whose figures are all approved.
  const dashedLast = pending > 0;
  const values = points.map((p, i) => (i === last ? p.value + pending : p.value));
  // Headroom above the line for the label on the latest month.
  const xy = scale(values, w, base, 12).map(([x, y]) => [x, 64 + (y / base) * (base - 64)] as [number, number]);
  const solid = dashedLast ? xy.slice(0, last) : xy;
  const line = smooth(solid);
  const area = solid.length > 1 ? `${line} L${solid.at(-1)![0]},${base} L${solid[0]![0]},${base} Z` : "";
  const tip = xy[last]!;

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${w} ${h}`} className="h-52 w-full overflow-visible" role="img" aria-label={ariaLabel}>
        <defs>
          <linearGradient id={`a${id}`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.3" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75].map((f) => (
          <line key={f} x1="0" x2={w} y1={base * f} y2={base * f} stroke="var(--line)" strokeDasharray="3 6" />
        ))}
        {area ? (
          <motion.path d={area} fill={`url(#a${id})`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.9, delay: 0.6 }} />
        ) : null}
        <motion.path
          d={line}
          fill="none"
          stroke="var(--accent)"
          strokeWidth={3}
          strokeLinecap="round"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 1.4, ease: EASE, delay: 0.2 }}
        />
        {dashedLast && solid.length ? (
          <motion.path
            d={`M${solid.at(-1)![0]},${solid.at(-1)![1]} L${tip[0]},${tip[1]}`}
            stroke="var(--accent)"
            strokeWidth={2.5}
            strokeDasharray="5 7"
            strokeLinecap="round"
            initial={{ opacity: 0 }}
            animate={{ opacity: 0.85 }}
            transition={{ delay: 1.5 }}
          />
        ) : null}
        {xy.map(([x, y], i) =>
          i === last ? null : (
            <motion.circle
              key={points[i]!.label}
              cx={x}
              cy={y}
              r={5}
              fill="var(--surface)"
              stroke="var(--accent)"
              strokeWidth={2.5}
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ delay: 0.4 + i * 0.12, type: "spring", stiffness: 300, damping: 18 }}
            />
          ),
        )}
        <motion.circle
          cx={tip[0]}
          cy={tip[1]}
          r={7}
          fill="var(--surface)"
          stroke="var(--accent)"
          strokeWidth={4}
          strokeDasharray={dashedLast ? "3 3" : undefined}
          initial={{ scale: 0 }}
          animate={{ scale: [0, 1.25, 1] }}
          transition={{ delay: 1.5, duration: 0.5 }}
        />
        {points.map((p, i) => (
          <text key={p.label} x={xy[i]![0]} y={h - 2} textAnchor="middle" fontSize="12" fill="var(--muted)">
            {p.label}
          </text>
        ))}
      </svg>
      <motion.div
        className="card pointer-events-none absolute top-0 right-0 bg-surface px-3 py-2 text-right"
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 1.6, duration: 0.4 }}
      >
        <p className="num text-sm font-semibold whitespace-nowrap">{format(values[last]!)}</p>
        <p className="text-xs whitespace-nowrap text-muted">{points[last]!.note ?? points[last]!.label}</p>
      </motion.div>
    </div>
  );
}

/** A ring that sweeps to `value` (0..1). */
export function Donut({ value, label }: { value: number; label: string }) {
  const id = useId();
  const r = 52;
  const c = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(1, value));
  return (
    <svg viewBox="0 0 132 132" className="size-36" role="img" aria-label={label}>
      <defs>
        <linearGradient id={`d${id}`} x1="0" x2="1" y1="0" y2="1">
          <stop offset="0%" stopColor="var(--accent)" />
          <stop offset="100%" stopColor="var(--good)" />
        </linearGradient>
      </defs>
      <circle cx="66" cy="66" r={r} fill="none" stroke="var(--sunken)" strokeWidth="13" />
      <motion.circle
        cx="66"
        cy="66"
        r={r}
        fill="none"
        stroke={`url(#d${id})`}
        strokeWidth="13"
        strokeLinecap="round"
        strokeDasharray={c}
        transform="rotate(-90 66 66)"
        initial={{ strokeDashoffset: c }}
        animate={{ strokeDashoffset: c * (1 - clamped) }}
        transition={{ duration: 1.4, ease: EASE, delay: 0.3 }}
      />
    </svg>
  );
}

/** Small rising bars, e.g. documents processed per month. */
export function Bars({ values, label }: { values: number[]; label: string }) {
  const max = Math.max(...values, 1);
  return (
    <div className="flex h-24 items-end gap-2" role="img" aria-label={label}>
      {values.map((v, i) => (
        <motion.span
          key={i}
          className="w-3.5 rounded-full"
          style={{
            background:
              i % 2 ? "linear-gradient(180deg, var(--violet), var(--accent))" : "linear-gradient(180deg, var(--accent-2), var(--accent))",
          }}
          initial={{ height: 0 }}
          animate={{ height: `${Math.max(8, (v / max) * 100)}%` }}
          transition={{ duration: 0.8, delay: 0.3 + i * 0.07, ease: EASE }}
        />
      ))}
    </div>
  );
}
