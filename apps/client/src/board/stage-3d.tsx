// The 3D board with its canvas. Stage.tsx loads this file only for a computer
// with a graphics card: three.js and everything of the 3D board come with it.
import { useEffect, useMemo, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { US_MAP } from '@rallare/maps';
import { Board, type BoardProps } from './Board.js';
import { LENS } from './camera.js';
import type { StageProps } from './Stage.js';
import { buildWorld } from './world.js';

/** After sleep a browser gives the graphics card back by itself. If it takes longer than this, it will not. */
const PATIENCE_MS = 4000;

interface Stage3DProps extends StageProps, Pick<BoardProps, 'onTooSlow' | 'place'> {
  /** Keep the last picture and draw no more: the Photo board takes over. */
  still: boolean;
  /** True when the whole Board shows, false when the graphics card has gone away. */
  onReady: (ready: boolean) => void;
  /** The graphics card does not come back. */
  onLost: () => void;
}

export default function Stage3D({ alwaysDraw = false, still, onReady, onLost, ...board }: Stage3DProps) {
  const world = useMemo(() => buildWorld(US_MAP), []);
  // Kept here, because the canvas goes back to its own `dpr` each time it renders.
  const [sharpest, setSharpest] = useState(1.5);
  return (
    <Canvas
      frameloop={still ? 'never' : alwaysDraw ? 'always' : 'demand'}
      flat
      dpr={[1, sharpest]}
      camera={{ fov: LENS, position: [0, 80, 50], near: 1, far: 400 }}
      gl={{ antialias: true, stencil: false }}
    >
      <Lost onReady={onReady} onLost={onLost} />
      <GoOn still={still} />
      <Board world={world} {...board} onReady={() => onReady(true)} onSharpness={setSharpest} />
    </Canvas>
  );
}

/** Tells when the graphics card goes away and comes back, or is gone for good. */
function Lost({ onReady, onLost }: Pick<Stage3DProps, 'onReady' | 'onLost'>) {
  const canvas = useThree((s) => s.gl.domElement);
  useEffect(() => {
    let timer = 0;
    const lost = () => { onReady(false); clearTimeout(timer); timer = window.setTimeout(onLost, PATIENCE_MS); };
    const back = () => { clearTimeout(timer); onReady(true); };
    canvas.addEventListener('webglcontextlost', lost);
    canvas.addEventListener('webglcontextrestored', back);
    return () => {
      clearTimeout(timer);
      canvas.removeEventListener('webglcontextlost', lost);
      canvas.removeEventListener('webglcontextrestored', back);
    };
  }, [canvas, onReady, onLost]);
  return null;
}

/** Draws again when the person has asked for the 3D board back. */
function GoOn({ still }: Pick<Stage3DProps, 'still'>) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => { if (!still) invalidate(); }, [still, invalidate]);
  return null;
}
