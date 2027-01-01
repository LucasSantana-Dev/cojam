'use client';

// A member's full body (20x48 art) in front of the room's stage. The size is a
// whole multiple of the art, set by the CSS (`--k`); the source is never
// smoothed. A pose that does not load falls back to the plain front sprite, and
// a front sprite that does not load falls back to a drawn figure of the same
// size with the person's initial, so nobody is ever just a name in the air.
import { useState } from 'react';
import { danceFrontSrc, frontSrc, upFrontSrc } from '@/lib/characters';

export type Pose = 'front' | 'up' | 'dance';

const SRC = { front: frontSrc, up: upFrontSrc, dance: danceFrontSrc } as const;

interface CharacterSpriteProps {
  characterId: number;
  pose?: Pose;
  initial: string;
}

export function CharacterSprite({ characterId, pose = 'front', initial }: CharacterSpriteProps) {
  const [failed, setFailed] = useState<readonly string[]>([]);
  const src = [SRC[pose](characterId), frontSrc(characterId)].find((s) => !failed.includes(s));
  if (!src) {
    return (
      <span className="px-sprite px-sprite--none" data-testid="sprite-fallback" aria-hidden="true">
        <svg viewBox="0 0 20 48" shapeRendering="crispEdges" focusable="false">
          <path d="M7 3h6v1h1v7h-1v2h2v1h2v15h-3v16h-3V32H9v13H6V29H3V14h2v-1h2v-2H6V4h1z" />
        </svg>
        <span className="px-sprite__initial">{initial}</span>
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- pixel art must reach the browser untouched (no optimizer resampling)
    <img className="px-sprite" src={src} alt="" draggable={false} onError={() => setFailed((f) => [...f, src])} />
  );
}
