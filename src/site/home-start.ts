// The home page's one script in the HTML: everything else (home.ts) starts once the page has
// painted, so no script's work stands between a slow phone and the hero's still (docs/website.md
// §6). Its files are on their way meanwhile, preloaded at low priority (vite.config.ts
// homeScriptsLast). A page opened in a background tab paints, and so starts, when it is looked at.

let started = false;
function start(): void {
  if (started) return;
  started = true;
  void import('./home.ts');
}

try {
  // First painted (the browser's own word for it, once it is on the screen), then a task of its own.
  new PerformanceObserver(() => setTimeout(start)).observe({ type: 'paint', buffered: true });
} catch {
  // A browser that does not say: after its first frame.
  requestAnimationFrame(() => setTimeout(start));
}
// Whatever it says, a page in view does not wait for ever.
setTimeout(() => {
  if (!document.hidden) start();
  else document.addEventListener('visibilitychange', start, { once: true });
}, 3000);
