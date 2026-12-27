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

export default function Stage3D({ alwaysDraw = false, onLost, ...board }: StageProps & Pick<BoardProps, 'onReady' | 'onTooSlow'> & { onLost: () => void }) {
  const world = useMemo(() => buildWorld(US_MAP), []);
  // Kept here, because the canvas goes back to its own `dpr` each time it renders.
  const [sharpest, setSharpest] = useState(1.5);
  return (
    <Canvas
      frameloop={alwaysDraw ? 'always' : 'demand'}
      flat
      dpr={[1, sharpest]}
      camera={{ fov: LENS, position: [0, 80, 50], near: 1, far: 400 }}
      gl={{ antialias: true, stencil: false }}
    >
      <Lost onLost={onLost} />
      <Board world={world} {...board} onSharpness={setSharpest} />
    </Canvas>
  );
}

/** Tells when the graphics card is gone for good. */
function Lost({ onLost }: { onLost: () => void }) {
  const canvas = useThree((s) => s.gl.domElement);
  useEffect(() => {
    let timer = 0;
    const lost = () => { clearTimeout(timer); timer = window.setTimeout(onLost, PATIENCE_MS); };
    const back = () => clearTimeout(timer);
    canvas.addEventListener('webglcontextlost', lost);
    canvas.addEventListener('webglcontextrestored', back);
    return () => {
      clearTimeout(timer);
      canvas.removeEventListener('webglcontextlost', lost);
      canvas.removeEventListener('webglcontextrestored', back);
    };
  }, [canvas, onLost]);
  return null;
}
