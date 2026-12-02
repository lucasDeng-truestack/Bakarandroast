import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Light snowfall for the Christmas season (see lib/season.ts for when it shows). Pure CSS, fixed
 * positions so the server and client render the same, decorative only, and frozen by the
 * reduced-motion rules in globals.css. Place it inside a `relative` box.
 */
const FLAKES = [
  { x: 4, size: 6, delay: 0, dur: 11 },
  { x: 11, size: 4, delay: 3.5, dur: 13 },
  { x: 19, size: 7, delay: 1.2, dur: 10 },
  { x: 27, size: 5, delay: 6, dur: 14 },
  { x: 34, size: 4, delay: 2.4, dur: 12 },
  { x: 42, size: 6, delay: 8, dur: 11 },
  { x: 50, size: 5, delay: 0.8, dur: 15 },
  { x: 57, size: 7, delay: 4.6, dur: 12 },
  { x: 64, size: 4, delay: 9.5, dur: 13 },
  { x: 71, size: 6, delay: 2, dur: 10 },
  { x: 78, size: 5, delay: 7, dur: 14 },
  { x: 85, size: 4, delay: 1.6, dur: 12 },
  { x: 91, size: 7, delay: 5.2, dur: 11 },
  { x: 97, size: 5, delay: 3, dur: 13 },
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
