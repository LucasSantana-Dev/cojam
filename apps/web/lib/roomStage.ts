// The room's own stage (DESIGN.md "The room"): the same art plates and screen
// boxes as Modo palco (lib/palco WORLDS), handed to globals.css as custom
// properties so no number of the art is typed twice. The CSS multiplies them by
// `--k`, one whole number, and picks the wide or the phone plate by width.
import type { CSSProperties } from 'react';
import { SKY_H, SPRITE_H, SPRITE_W, WORLDS, type WorldKind } from './palco';

// The plate's own colours at its outer columns, sky to grass.
const P = {
  line: 'oklch(0.1625 0.0352 287.2)',
  ink: 'oklch(0.1663 0.0645 288.9)',
  hill1: 'oklch(0.1954 0.0699 292.4)',
  hill2: 'oklch(0.2117 0.0555 290.4)',
  dusk0: 'oklch(0.2271 0.0978 294.3)',
  dusk1: 'oklch(0.2329 0.0833 294.0)',
  dusk2: 'oklch(0.2555 0.0859 295.0)',
  dusk3: 'oklch(0.2633 0.1036 296.1)',
  dusk4: 'oklch(0.2928 0.1089 295.4)',
  dusk5: 'oklch(0.319 0.1198 296.1)',
} as const;

// The flat colours that carry the wide plate to the sides of a wider window, as
// [first art row, colour]: what plainSideColours reads from the outer columns of
// WORLDS.wide.src. Read them again if the plate changes.
const SIDE_BANDS: Record<'l' | 'r', ReadonlyArray<readonly [number, string]>> = {
  l: [[0, P.line], [54, P.hill2], [60, P.dusk1], [96, P.dusk2], [99, P.line], [100, P.dusk3], [117, P.dusk5], [123, P.hill2], [128, P.dusk1], [148, P.ink], [149, P.line]],
  r: [[0, P.line], [52, P.hill1], [55, P.hill2], [60, P.dusk1], [84, P.dusk0], [85, P.dusk1], [100, P.dusk3], [108, P.dusk2], [110, P.ink], [117, P.dusk4], [118, P.dusk5], [139, P.hill1], [141, P.hill2], [144, P.hill1], [155, P.ink], [156, P.line]],
};

const row = (y: number) => `calc(${y}px * var(--k))`;

function bands(side: 'l' | 'r'): string {
  const list = SIDE_BANDS[side];
  const stops = list.map(([y, c], i) => `${c} ${row(y)} ${row(list[i + 1]?.[0] ?? WORLDS.wide.H)}`);
  return `linear-gradient(${stops.join(', ')})`;
}

function plate(kind: WorldKind): Record<string, string> {
  const w = WORLDS[kind];
  return {
    [`--${kind}-art`]: `url(${w.src})`,
    [`--${kind}-sky`]: `url(${w.sky})`,
    [`--${kind}-w`]: `${w.W}px`,
    [`--${kind}-h`]: `${w.H}px`,
    [`--${kind}-x`]: `${w.screen.x}px`,
    [`--${kind}-y`]: `${w.screen.y}px`,
    [`--${kind}-sw`]: `${w.screen.w}px`,
    [`--${kind}-sh`]: `${w.screen.h}px`,
  };
}

export const ROOM_STAGE_VARS = {
  ...plate('wide'),
  ...plate('phone'),
  '--sky-h': `${SKY_H}px`,
  '--body-w': `${SPRITE_W}px`,
  '--body-h': `${SPRITE_H}px`,
  '--bands-l': bands('l'),
  '--bands-r': bands('r'),
} as CSSProperties;
