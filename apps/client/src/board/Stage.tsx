// The whole 3D picture: the canvas, the light, and the Board in it. Screens
// use this and nothing else from `board/`, so what is inside can change.
import { useMemo } from 'react';
import { Canvas } from '@react-three/fiber';
import { US_MAP } from '@rallare/maps';
import { NeutralToneMapping } from 'three';
import { Board, type BoardProps } from './Board.js';
import { LENS } from './camera.js';
import { buildWorld } from './world.js';

export type { Journey } from './Board.js';

export interface StageProps extends Omit<BoardProps, 'world'> {
  /** Draw every frame, to measure speed. */
  alwaysDraw?: boolean;
}

export function Stage({ alwaysDraw = false, ...board }: StageProps) {
  const world = useMemo(() => buildWorld(US_MAP), []);
  return (
    <Canvas
      frameloop={alwaysDraw ? 'always' : 'demand'}
      shadows="percentage"
      dpr={[1, 1.6]}
      camera={{ fov: LENS, position: [0, 80, 50], near: 1, far: 400 }}
      gl={{ antialias: true, toneMapping: NeutralToneMapping, toneMappingExposure: 1 }}
    >
      <Board world={world} {...board} />
    </Canvas>
  );
}
