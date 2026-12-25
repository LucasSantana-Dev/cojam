import { describe, expect, it } from 'vitest';
import { WORLDS } from './palco';
import { ROOM_STAGE_VARS } from './roomStage';

const vars = ROOM_STAGE_VARS as Record<string, string>;

describe('ROOM_STAGE_VARS', () => {
  it.each(['wide', 'phone'] as const)('hands the %s plate of Modo palco to the CSS', (kind) => {
    const w = WORLDS[kind];
    expect(vars[`--${kind}-art`]).toBe(`url(${w.src})`);
    expect(vars[`--${kind}-w`]).toBe(`${w.W}px`);
    expect([vars[`--${kind}-x`], vars[`--${kind}-y`]]).toEqual([`${w.screen.x}px`, `${w.screen.y}px`]);
  });

  it.each(['--bands-l', '--bands-r'])('%s has hard steps on whole art rows, from the sky to the ground', (side) => {
    const rows = [...vars[side].matchAll(/calc\((\d+)px \* var\(--k\)\)/g)].map((m) => Number(m[1]));
    expect(rows[0]).toBe(0);
    expect(rows.at(-1)).toBe(WORLDS.wide.H);
    // Every band starts where the one above it ends: no blend between them.
    for (let i = 1; i < rows.length - 1; i += 2) expect(rows[i]).toBe(rows[i + 1]);
  });
});
