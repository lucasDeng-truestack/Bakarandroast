/**
 * Runs `fn` now and then every `ms` while the page is on screen, and once more as soon as the
 * visitor comes back to the tab. A background tab never calls it: a tab left open polling every
 * minute would keep the database awake around the clock (it sleeps after 5 idle minutes, and
 * the free plan has limited hours). Returns the cleanup for a useEffect.
 */
export function everyWhileVisible(fn: () => void, ms: number): () => void {
  const visible = () => document.visibilityState === "visible";
  if (visible()) fn();
  const id = setInterval(() => {
    if (visible()) fn();
  }, ms);
  const onVisibility = () => {
    if (visible()) fn();
  };
  document.addEventListener("visibilitychange", onVisibility);
  return () => {
    clearInterval(id);
    document.removeEventListener("visibilitychange", onVisibility);
  };
}
