"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { finePointerMotion } from "@/lib/motion";
import { cn } from "@/lib/utils";

const GAP = 170; // px of pointer travel between drops (wide, so photos do not pile up)
const CAP = 7; // tiles alive at once
const W = 120;
const H = 150;
// Small 4:5 crops of our own dishes (public/images/food).
const PHOTOS = ["chicken", "wings", "lamb", "corn", "stuffing", "moutabal", "muhammara"].map(
  (n) => `/images/food/trail-${n}.webp`,
);

/**
 * Hover photo trail (motion.md): moving the mouse across the wrapped section drops small tilted
 * food photo tiles along the path that stay a moment, then fade and fall slowly and are removed. Behind the content,
 * pointer-events-none, so clicks and text selection pass through. Fine pointers only, off under
 * reduced motion (checked per move, after mount). One section per page at most.
 *
 * Speed: tiles move with the browser's own Web Animations (transform and opacity only), so the
 * GPU runs them without the main thread; each tile is its own layer from the start, and the layer
 * box is contained, so a new tile never makes the text above it repaint.
 */
export function PhotoTrail({ children, className }: { children: ReactNode; className?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const box = host.current;
    const tiles = layer.current;
    if (!box || !tiles) return;
    const live = new Set<Animation>();
    let last: { x: number; y: number } | null = null;
    let n = 0;
    // Fetch the photos the first time the mouse comes in, so tiles never drop empty for long.
    let warmed = false;
    const warm = () => {
      if (warmed || !finePointerMotion()) return;
      warmed = true;
      PHOTOS.forEach((src) => (new Image().src = src));
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || live.size >= CAP || !finePointerMotion()) return;
      if (last && Math.hypot(e.pageX - last.x, e.pageY - last.y) < GAP) return;
      last = { x: e.pageX, y: e.pageY };
      const r = box.getBoundingClientRect();
      const tilt = (n++ % 2 ? 1 : -1) * (6 + Math.random() * 8);
      const tile = document.createElement("div");
      tile.className = cn("absolute rounded-card-sm", n % 3 ? "photo-gradient" : "cta-gradient");
      Object.assign(tile.style, {
        left: `${e.clientX - r.left - W / 2}px`,
        top: `${e.clientY - r.top - H / 2}px`,
        width: `${W}px`,
        height: `${H}px`,
        opacity: "0",
        backgroundImage: `url(${PHOTOS[n % PHOTOS.length]})`,
        backgroundSize: "cover",
        backgroundPosition: "center",
        boxShadow: "0 6px 16px rgb(0 0 0 / 0.22)",
        willChange: "transform, opacity",
      });
      tiles.appendChild(tile);
      // In quickly, stay a while so the photo can be seen, then drift down and fade slowly.
      const run = tile.animate(
        [
          { offset: 0, opacity: 0, transform: `rotate(${tilt}deg) scale(0.6)`, easing: "cubic-bezier(0.16, 1, 0.3, 1)" },
          { offset: 0.1, opacity: 1, transform: `rotate(${tilt}deg) scale(1)`, easing: "linear" },
          { offset: 0.5, opacity: 1, transform: `translateY(16px) rotate(${tilt * 1.15}deg) scale(1)`, easing: "cubic-bezier(0.4, 0, 1, 1)" },
          { offset: 1, opacity: 0, transform: `translateY(110px) rotate(${tilt * 1.6}deg) scale(0.94)` },
        ],
        { duration: 3200, fill: "forwards" },
      );
      live.add(run);
      const done = () => {
        live.delete(run);
        tile.remove();
      };
      // Settles when it ends or is cancelled (cancel rejects), whether or not frames are drawn.
      run.finished.then(done, done);
    };
    const onLeave = () => (last = null);

    box.addEventListener("pointermove", onMove, { passive: true });
    box.addEventListener("pointerleave", onLeave);
    box.addEventListener("pointerenter", warm, { passive: true });
    return () => {
      box.removeEventListener("pointermove", onMove);
      box.removeEventListener("pointerleave", onLeave);
      box.removeEventListener("pointerenter", warm);
      live.forEach((run) => run.cancel());
      live.clear();
      tiles.replaceChildren();
    };
  }, []);

  return (
    <div ref={host} className={cn("relative isolate", className)}>
      <div ref={layer} aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden [contain:strict]" />
      {children}
    </div>
  );
}
