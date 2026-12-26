// The whole 3D picture: the canvas, the light, and the Board in it. Screens
// use this and nothing else from `board/`, so what is inside can change.
import { useMemo } from 'react';
import { Canvas } from '@react-three/fiber';
import { US_MAP } from '@rallare/maps';
import type { RouteId } from '@rallare/engine';
import { ACESFilmicToneMapping } from 'three';
import { Board, type BoardProps } from './Board.js';
import { buildWorld } from './world.js';

/** A train that runs along Claimed routes: the reward for a finished Destination ticket. */
export interface Journey {
  /** Changes for each new run. */
  id: string;
  /** Claimed routes in travel order, from the first City to the last. */
  routes: RouteId[];
  color: string;
}

export interface StageProps extends Omit<BoardProps, 'world'> {
  /** Draw every frame, to measure speed. */
  alwaysDraw?: boolean;
  /** A train to run now, or null. */
  journey?: Journey | null;
  /** The front page: nobody plays, the camera drifts slowly, and nothing can be clicked. */
  attract?: boolean;
}

export function Stage({ alwaysDraw = false, journey: _journey, attract: _attract, ...board }: StageProps) {
  const world = useMemo(() => buildWorld(US_MAP), []);
  return (
    <Canvas
      frameloop={alwaysDraw ? 'always' : 'demand'}
      shadows="percentage"
      orthographic
      dpr={[1, 1.6]}
      camera={{ position: [0, 48, 32], near: 0.1, far: 300 }}
      gl={{ antialias: true, toneMapping: ACESFilmicToneMapping, toneMappingExposure: 0.95 }}
    >
      <Board world={world} {...board} />
    </Canvas>
  );
}
