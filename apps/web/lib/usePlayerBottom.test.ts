import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { usePlayerBottom } from './usePlayerBottom';

const root = document.documentElement;

function player(rect: { right: number; bottom: number }) {
  const el = document.createElement('div');
  el.id = 'youtube-player';
  el.getBoundingClientRect = () => ({ ...rect }) as DOMRect;
  document.body.append(el);
  return rect;
}

function viewport(width: number, height: number) {
  vi.stubGlobal('innerWidth', width);
  vi.stubGlobal('innerHeight', height);
}

afterEach(() => {
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

describe('usePlayerBottom', () => {
  it('hands the line under the player to the CSS only while something is open', () => {
    viewport(390, 844);
    player({ right: 375, bottom: 447 });
    const { rerender } = renderHook(({ on }) => usePlayerBottom(on), { initialProps: { on: false } });
    expect(root.style.getPropertyValue('--r4-player-bottom')).toBe('');

    rerender({ on: true });
    expect(root.style.getPropertyValue('--r4-player-bottom')).toBe('455px');
    expect(root.dataset.playerClear).toBe('below');

    rerender({ on: false });
    expect(root.style.getPropertyValue('--r4-player-bottom')).toBe('');
    expect(root.dataset.playerClear).toBeUndefined();
  });

  it('sends a dialog to the side when there is room beside the player', () => {
    viewport(1440, 900);
    player({ right: 984, bottom: 583 });
    const { unmount } = renderHook(() => usePlayerBottom(true));
    expect(root.dataset.playerClear).toBe('side');
    expect(root.style.getPropertyValue('--r4-player-right')).toBe('992px');
    unmount();
  });

  it('is 0 without a player, and once the player scrolled out of view', () => {
    viewport(390, 844);
    const first = renderHook(() => usePlayerBottom(true));
    expect(root.style.getPropertyValue('--r4-player-bottom')).toBe('0px');
    first.unmount();

    const rect = player({ right: 375, bottom: 300 });
    const second = renderHook(() => usePlayerBottom(true));
    expect(root.style.getPropertyValue('--r4-player-bottom')).toBe('308px');
    act(() => {
      rect.bottom = -20;
      window.dispatchEvent(new Event('scroll'));
    });
    expect(root.style.getPropertyValue('--r4-player-bottom')).toBe('0px');
    second.unmount();
  });

  it('keeps the line while a second surface is still open', () => {
    viewport(390, 844);
    player({ right: 375, bottom: 447 });
    const menu = renderHook(() => usePlayerBottom(true));
    const dialog = renderHook(() => usePlayerBottom(true));
    dialog.unmount();
    expect(root.style.getPropertyValue('--r4-player-bottom')).toBe('455px');
    menu.unmount();
    expect(root.style.getPropertyValue('--r4-player-bottom')).toBe('');
  });
});
