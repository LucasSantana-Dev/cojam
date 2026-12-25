'use client';

// Where the YouTube player ends, as `--r4-player-bottom` on the root element,
// while at least one surface that must stay clear of it is open. The player's
// terms forbid covering it, so bottom sheets, the avatar menu and the confirm
// dialogs all start below this line. Without a player the value is 0px.
// Modal dialogs also get `data-player-clear` on the root: "side" when there is
// room to the right of the player (`--r4-player-right`), "below" otherwise.
import { useEffect } from 'react';

const GAP_PX = 8;
const SIDE_MIN_PX = 280;
const BELOW_MIN_PX = 240;
const PROP = '--r4-player-bottom';
const PROP_RIGHT = '--r4-player-right';
let users = 0;

function measure() {
  const player = document.getElementById('youtube-player');
  const rect = player?.getBoundingClientRect();
  const bottom = rect ? Math.ceil(rect.bottom) : 0;
  const root = document.documentElement;
  root.style.setProperty(PROP, bottom > 0 ? `${bottom + GAP_PX}px` : '0px');
  root.style.setProperty(PROP_RIGHT, `${Math.ceil(rect?.right ?? 0) + GAP_PX}px`);
  if (rect && bottom > 0 && window.innerWidth - rect.right >= SIDE_MIN_PX) root.dataset.playerClear = 'side';
  else if (bottom > 0 && window.innerHeight - bottom >= BELOW_MIN_PX) root.dataset.playerClear = 'below';
  else delete root.dataset.playerClear;
}

export function usePlayerBottom(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    users += 1;
    measure();
    window.addEventListener('scroll', measure, { passive: true });
    window.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('scroll', measure);
      window.removeEventListener('resize', measure);
      users -= 1;
      if (users > 0) return;
      const root = document.documentElement;
      root.style.removeProperty(PROP);
      root.style.removeProperty(PROP_RIGHT);
      delete root.dataset.playerClear;
    };
  }, [active]);
}
