import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { get } from 'svelte/store';
import { toastMessage, pendingReadyToast, showToast, clearToast, runToastRetryAction } from './toast';

describe('toast', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    clearToast();
    pendingReadyToast.set(null);
  });

  it('starts empty', () => {
    expect(get(toastMessage)).toBeNull();
    expect(get(pendingReadyToast)).toBeNull();
  });

  it('shows a toast and auto-clears after the default duration', () => {
    showToast('Hello');
    expect(get(toastMessage)).toEqual({ text: 'Hello' });
    vi.advanceTimersByTime(7999);
    expect(get(toastMessage)).toEqual({ text: 'Hello' });
    vi.advanceTimersByTime(2);
    expect(get(toastMessage)).toBeNull();
  });

  it('keeps error toasts longer', () => {
    showToast('Failed', undefined, undefined, { error: true });
    expect(get(toastMessage)?.error).toBe(true);
    vi.advanceTimersByTime(8001);
    expect(get(toastMessage)).not.toBeNull();
    vi.advanceTimersByTime(12_000);
    expect(get(toastMessage)).toBeNull();
  });

  it('extends duration for goTo toasts', () => {
    showToast('Ready', { type: 'squad', name: 'Alpha', id: 's1', channelId: 'c1' });
    vi.advanceTimersByTime(8001);
    expect(get(toastMessage)).not.toBeNull();
    vi.advanceTimersByTime(4000);
    expect(get(toastMessage)).toBeNull();
  });

  it('extends duration for retry toasts', () => {
    const retry = { label: 'Retry', action: vi.fn() };
    showToast('Failed', undefined, retry);
    vi.advanceTimersByTime(8001);
    expect(get(toastMessage)).not.toBeNull();
    vi.advanceTimersByTime(4000);
    expect(get(toastMessage)).toBeNull();
  });

  it('stores an externalLink and extends duration', () => {
    showToast('Submitted', undefined, undefined, {
      externalLink: { href: 'https://sepolia.etherscan.io/tx/0xabc', label: 'Verify on sepolia.etherscan.io' },
    });
    expect(get(toastMessage)?.externalLink?.label).toBe('Verify on sepolia.etherscan.io');
    vi.advanceTimersByTime(8001);
    expect(get(toastMessage)).not.toBeNull();
    vi.advanceTimersByTime(4000);
    expect(get(toastMessage)).toBeNull();
  });

  it('clears toast and cancels the timer', () => {
    showToast('Hello');
    clearToast();
    expect(get(toastMessage)).toBeNull();
    vi.advanceTimersByTime(10000);
    expect(get(toastMessage)).toBeNull();
  });

  it('runs the retry action when requested', () => {
    const retry = { label: 'Retry', action: vi.fn() };
    showToast('Failed', undefined, retry);
    runToastRetryAction();
    expect(retry.action).toHaveBeenCalledTimes(1);
  });

  it('does nothing when running retry without an action', () => {
    showToast('Hello');
    expect(() => runToastRetryAction()).not.toThrow();
  });
});
