// The whole picture of the Board. Screens use this and nothing else from
// `board/`, so what is inside can change. It shows one of two boards with the
// same props: the 3D board, or the Photo board on a computer without a
// graphics card (how-to-draw.ts).
import { Component, lazy, Suspense, useCallback, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { BoardProps } from './Board.js';
import { howToDraw } from './how-to-draw.js';
import { PhotoBoard, SmallPhoto } from './photo-board.js';

export type { Journey } from './Board.js';

export interface StageProps extends Omit<BoardProps, 'world' | 'onReady' | 'onTooSlow'> {
  /** Draw every frame, to measure speed. */
  alwaysDraw?: boolean;
}

const Stage3D = lazy(() => import('./stage-3d.js'));

export function Stage(props: StageProps) {
  const kind = useSyncExternalStore(howToDraw.subscribe, howToDraw.snapshot);
  return kind === 'photo' ? <PhotoBoard {...props} /> : <OverPhoto {...props} />;
}

/** The 3D board. The small Photo holds its place until it is ready and has faded in, and while the graphics card is away. */
function OverPhoto(props: StageProps) {
  const [ready, setReady] = useState(false);
  const [covered, setCovered] = useState(false);
  // The Game goes on in the same place: only the picture changes.
  const onTooSlow = useCallback(() => { if (!howToDraw.asked()) howToDraw.show('photo', true); }, []);
  const onLost = useCallback(() => howToDraw.show('photo', false), []);
  return (
    <>
      {ready && covered ? null : <SmallPhoto {...props} />}
      <IfItFails onFail={onLost}>
        <Suspense fallback={null}>
          <div className="stage-3d" style={{ position: 'absolute', inset: 0, opacity: ready ? 1 : 0, transition: 'opacity .5s' }} onTransitionEnd={() => setCovered(ready)}>
            <Stage3D {...props} onReady={setReady} onTooSlow={onTooSlow} onLost={onLost} />
          </div>
        </Suspense>
      </IfItFails>
    </>
  );
}

/** Whatever goes wrong with the 3D board, the Photo board still works. */
class IfItFails extends Component<{ children: ReactNode; onFail: () => void }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  override componentDidCatch() { this.props.onFail(); }
  override render() { return this.state.failed ? null : this.props.children; }
}
