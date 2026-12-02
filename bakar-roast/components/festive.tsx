import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Light snowfall for the Christmas season (see lib/season.ts for when it shows). Pure CSS, fixed
 * positions so the server and client render the same, decorative only, and frozen by the
 * reduced-motion rules in globals.css. Place it inside a `relative` box.
 */
const FLAKES = [
  { x: 2, size: 9, delay: 11.4, dur: 12 },
  { x: 6, size: 12, delay: 0.6, dur: 13 },
  { x: 10, size: 7, delay: 4.4, dur: 9 },
  { x: 15, size: 11, delay: 2.6, dur: 9 },
  { x: 19, size: 10, delay: 5.0, dur: 10 },
  { x: 23, size: 7, delay: 6.6, dur: 9 },
  { x: 27, size: 11, delay: 1.5, dur: 10 },
  { x: 31, size: 12, delay: 7.5, dur: 9 },
  { x: 35, size: 11, delay: 7.0, dur: 9 },
  { x: 40, size: 8, delay: 0.6, dur: 10 },
  { x: 44, size: 9, delay: 5.0, dur: 13 },
  { x: 48, size: 7, delay: 6.9, dur: 13 },
  { x: 52, size: 12, delay: 2.2, dur: 13 },
  { x: 56, size: 11, delay: 7.7, dur: 11 },
  { x: 60, size: 7, delay: 6.6, dur: 9 },
  { x: 65, size: 11, delay: 0.7, dur: 10 },
  { x: 69, size: 10, delay: 8.2, dur: 12 },
  { x: 73, size: 9, delay: 5.6, dur: 12 },
  { x: 77, size: 9, delay: 3.6, dur: 10 },
  { x: 81, size: 12, delay: 9.4, dur: 9 },
  { x: 85, size: 11, delay: 3.6, dur: 12 },
  { x: 90, size: 9, delay: 8.8, dur: 11 },
  { x: 94, size: 11, delay: 11.8, dur: 9 },
  { x: 98, size: 11, delay: 5.0, dur: 11 },
];

export function Snowfall({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn("pointer-events-none absolute inset-0 overflow-hidden", className)}>
      {FLAKES.map((f, i) => (
        <span
          key={i}
          className="snowflake"
          style={{
            left: `${f.x}%`,
            width: f.size,
            height: f.size,
            animationDelay: `-${f.delay}s`,
            animationDuration: `${f.dur}s`,
          }}
        />
      ))}
    </div>
  );
}

/** A small pine-green pill for seasonal notes ("Christmas 2026 pre-orders are open"). */
export function FestiveChip({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex w-fit items-center gap-2 rounded-full border border-pine/40 bg-pine/10 px-3.5 py-1.5 text-[14px] font-semibold text-pine",
        className,
      )}
    >
      <TreeMark />
      {children}
    </span>
  );
}

/** A tiny pine tree with a star, drawn in the current colour. */
export function TreeMark({ size = 16 }: { size?: number }) {
  return (
    <svg aria-hidden viewBox="0 0 16 16" width={size} height={size} className="flex-none">
      <circle cx="8" cy="2" r="1.4" fill="rgb(var(--ember))" />
      <path d="M8 3.4 4.2 8h2L3.5 11.8h3.3V14.4h2.4v-2.6h3.3L9.8 8h2Z" fill="currentColor" />
    </svg>
  );
}
