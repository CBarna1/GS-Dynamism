/** The part of `document` the poller needs (injectable for tests). */
export type VisibilitySource = Pick<Document, 'hidden' | 'addEventListener' | 'removeEventListener'>;

/**
 * Calls `fn` every `intervalMs` while the page is visible. While the tab is
 * hidden nothing runs; when it becomes visible again `fn` runs at once and the
 * interval restarts. Returns a function that stops everything.
 */
export function startPolling(fn: () => void, intervalMs: number, doc: VisibilitySource = document): () => void {
  let timer: ReturnType<typeof setInterval> | null = null;

  const start = () => {
    if (timer === null) timer = setInterval(fn, intervalMs);
  };
  const pause = () => {
    if (timer !== null) clearInterval(timer);
    timer = null;
  };
  const onVisibility = () => {
    if (doc.hidden) {
      pause();
    } else if (timer === null) {
      fn();
      start();
    }
  };

  if (!doc.hidden) start();
  doc.addEventListener('visibilitychange', onVisibility);

  return () => {
    pause();
    doc.removeEventListener('visibilitychange', onVisibility);
  };
}
