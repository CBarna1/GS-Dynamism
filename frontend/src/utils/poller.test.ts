import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { startPolling, type VisibilitySource } from './poller';

function fakeDocument(hidden = false) {
  const target = new EventTarget() as EventTarget & { hidden: boolean };
  target.hidden = hidden;
  const setHidden = (value: boolean) => {
    target.hidden = value;
    target.dispatchEvent(new Event('visibilitychange'));
  };
  return { doc: target as VisibilitySource, setHidden };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('startPolling', () => {
  test('runs on the interval while visible, not immediately', () => {
    const fn = vi.fn();
    const { doc } = fakeDocument();
    const stop = startPolling(fn, 10_000, doc);
    expect(fn).toHaveBeenCalledTimes(0);
    vi.advanceTimersByTime(30_000);
    expect(fn).toHaveBeenCalledTimes(3);
    stop();
  });

  test('pauses while the tab is hidden', () => {
    const fn = vi.fn();
    const { doc, setHidden } = fakeDocument();
    const stop = startPolling(fn, 10_000, doc);
    setHidden(true);
    vi.advanceTimersByTime(60_000);
    expect(fn).toHaveBeenCalledTimes(0);
    stop();
  });

  test('refreshes at once when the tab becomes visible again, then resumes', () => {
    const fn = vi.fn();
    const { doc, setHidden } = fakeDocument(true);
    const stop = startPolling(fn, 10_000, doc);
    vi.advanceTimersByTime(60_000);
    expect(fn).toHaveBeenCalledTimes(0);
    setHidden(false);
    expect(fn).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(10_000);
    expect(fn).toHaveBeenCalledTimes(2);
    stop();
  });

  test('stop() ends polling and listening', () => {
    const fn = vi.fn();
    const { doc, setHidden } = fakeDocument();
    const stop = startPolling(fn, 10_000, doc);
    stop();
    vi.advanceTimersByTime(30_000);
    setHidden(true);
    setHidden(false);
    expect(fn).toHaveBeenCalledTimes(0);
  });
});
