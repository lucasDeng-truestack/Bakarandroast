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

/** One galloping reindeer, facing right. `lead` gets the red nose. Drawn in the current colour. */
function Reindeer({ x, y, lead, delay }: { x: number; y: number; lead?: boolean; delay: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <g className="sleigh-bob" style={{ animationDelay: `-${delay}s` }}>
        {/* Legs, stretched in a gallop. */}
        <g stroke="currentColor" strokeWidth="4.5" strokeLinecap="round" fill="none">
          <path d="M72 52 88 62 98 60" />
          <path d="M68 55 80 68 90 70" />
          <path d="M36 52 20 60 10 56" />
          <path d="M40 55 28 68 16 68" />
        </g>
        <ellipse cx="54" cy="46" rx="25" ry="11.5" fill="currentColor" />
        <path d="M68 42 84 18 95 23 82 52Z" fill="currentColor" />
        <ellipse cx="96" cy="19" rx="10.5" ry="6" transform="rotate(8 96 19)" fill="currentColor" />
        <path d="M86 14 80 8 88 11Z" fill="currentColor" />
        <path d="M30 42 22 36" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
        {/* Antlers. */}
        <g stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" fill="none">
          <path d="M90 14 85 0M87.6 8 81 5M86 3 91-3" />
          <path d="M95 13 97-1M96 7 102 3M96.6 2 93-4" />
        </g>
        {/* Harness. */}
        <path d="M70 37 78 54" stroke="rgb(var(--ember))" strokeWidth="3" strokeLinecap="round" />
        <circle cx="106.5" cy="20.5" r={lead ? 3.4 : 2.2} fill={lead ? "rgb(214 40 40)" : "currentColor"} className={lead ? "festive-twinkle" : undefined} />
      </g>
    </g>
  );
}

/**
 * Santa's sleigh behind three reindeer, flying across the top of a hero and climbing as it goes,
 * then away for a while before the next pass. Decorative only. With reduced motion it sits still
 * in the top corner. Place it inside a `relative` box that clips its overflow.
 */
export function SleighFlyover({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn("pointer-events-none absolute inset-0 overflow-hidden", className)}>
      <svg viewBox="0 -12 470 120" className="sleigh-fly text-cream" fill="none">
        {/* Reins from the sleigh to the lead reindeer. */}
        <path d="M112 52C170 44 250 50 330 46 370 44 400 44 430 42" stroke="currentColor" strokeWidth="1.6" opacity="0.7" />
        <g className="sleigh-bob" style={{ animationDelay: "-0.9s" }}>
          {/* Sack of gifts. */}
          <path d="M22 58C10 40 22 22 40 26 56 30 58 50 48 62Z" fill="rgb(46 107 72)" />
          <path d="M34 26 38 18 44 27" stroke="rgb(233 185 73)" strokeWidth="3" strokeLinecap="round" />
          {/* Santa. */}
          <ellipse cx="70" cy="50" rx="13" ry="15" fill="rgb(200 44 38)" />
          <circle cx="74" cy="30" r="7.5" fill="rgb(241 201 165)" />
          <path d="M67 33C68 42 80 43 83 33 78 36 72 36 67 33Z" fill="#fff" />
          <path d="M66 27C68 16 80 14 86 24 80 22 72 23 66 27Z" fill="rgb(200 44 38)" />
          <circle cx="87.5" cy="24.5" r="3" fill="#fff" />
          <rect x="65.5" y="25.5" width="16" height="3.6" rx="1.8" fill="#fff" />
          {/* Sleigh body and runner. */}
          <path d="M10 76 14 50C14 44 20 44 23 48L34 60H96L108 40C112 32 124 36 119 46L106 76Z" fill="rgb(var(--ember))" />
          <path d="M22 66H100" stroke="rgb(233 185 73)" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M6 88H108C122 88 128 80 124 72M30 76V88M88 76V88" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" />
        </g>
        <Reindeer x={130} y={14} delay={0.3} />
        <Reindeer x={236} y={10} delay={0.6} />
        <Reindeer x={342} y={6} lead delay={0} />
      </svg>
    </div>
  );
}

/** Where the ornaments hang on PineTree: x, y and colour. */
const BAUBLES = [
  { x: 52, y: 52, c: "rgb(214 40 40)" },
  { x: 70, y: 72, c: "rgb(233 185 73)" },
  { x: 42, y: 86, c: "rgb(233 185 73)" },
  { x: 62, y: 100, c: "rgb(214 40 40)" },
  { x: 84, y: 112, c: "#fff" },
  { x: 30, y: 124, c: "rgb(214 40 40)" },
  { x: 56, y: 130, c: "rgb(233 185 73)" },
  { x: 92, y: 134, c: "rgb(214 40 40)" },
];

/** A decorated Christmas tree with a star, baubles that twinkle, snow on the boughs and at its foot. */
export function PineTree({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 120 172" className={cn("pointer-events-none", className)}>
      <ellipse cx="60" cy="160" rx="54" ry="9" fill="#fff" stroke="rgb(190 202 214)" strokeWidth="1.2" />
      <rect x="52" y="138" width="16" height="22" rx="2" fill="rgb(112 72 44)" />
      <path d="M60 20 32 62H46L22 100H40L10 144H110L80 100H98L74 62H88Z" fill="rgb(46 107 72)" />
      <path d="M60 20 46 41C54 46 66 46 74 41ZM46 62 37 76C50 82 70 82 83 76L74 62ZM40 100 29 116C48 124 72 124 91 116L80 100Z" fill="rgb(63 133 92)" />
      {/* Snow on the boughs. */}
      <path d="M33 62C40 66 44 60 50 64M70 64C76 60 80 66 87 62M23 100C31 104 36 98 43 102M77 102C84 98 89 104 97 100M12 142C22 147 28 140 36 144M84 144C92 140 98 147 108 142" stroke="#fff" strokeWidth="4" strokeLinecap="round" fill="none" />
      {/* Garland. */}
      <path d="M40 72C52 82 68 82 80 72M28 112C46 126 74 126 92 112" stroke="rgb(233 185 73)" strokeWidth="1.8" strokeLinecap="round" fill="none" opacity="0.9" />
      {BAUBLES.map((b, i) => (
        <circle key={i} cx={b.x} cy={b.y} r="4" fill={b.c} stroke="rgb(40 30 24 / 0.25)" strokeWidth="0.8" className="festive-twinkle" style={{ animationDelay: `-${(i * 0.45).toFixed(2)}s` }} />
      ))}
      <path d="M60 2 63.6 12.4 74.6 12.6 65.8 19.2 69 29.8 60 23.5 51 29.8 54.2 19.2 45.4 12.6 56.4 12.4Z" fill="rgb(233 185 73)" stroke="rgb(190 140 40)" strokeWidth="1" className="festive-twinkle" />
    </svg>
  );
}

/** Two trees standing at the foot of a hero, a big one on the left and a smaller one on the right. */
export function PineTrees({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn("pointer-events-none absolute inset-x-0 bottom-0", className)}>
      <PineTree className="absolute bottom-0 left-[max(8px,3vw)] h-[clamp(96px,17vw,250px)] w-auto" />
      <PineTree className="absolute bottom-0 left-[calc(max(8px,3vw)+clamp(58px,10vw,150px))] h-[clamp(60px,10vw,150px)] w-auto max-sm:hidden" />
      <PineTree className="absolute bottom-0 right-[max(8px,4vw)] h-[clamp(80px,13vw,196px)] w-auto" />
    </div>
  );
}
