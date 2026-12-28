// The whole picture of the Board. Screens use this and nothing else from
// `board/`, so what is inside can change. It shows one of two boards with the
// same props: the 3D board, or the Photo board on a computer without a
// graphics card (how-to-draw.ts).
import { Component, useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from 'react';
import { later } from '../later.js';
import type { BoardProps, Place } from './Board.js';
import { howToDraw } from './how-to-draw.js';
import { PhotoBoard, SmallPhoto } from './photo-board.js';

export type { Journey } from './Board.js';

export interface StageProps extends Omit<BoardProps, 'world' | 'place' | 'onReady' | 'onTooSlow'> {
  /** Draw every frame, to measure speed. */
  alwaysDraw?: boolean;
}

const Stage3D = later(() => import('./stage-3d.js').then((m) => m.default));

/** How long one board fades into the other. */
const FADE_MS = 400;

export function Stage(props: StageProps) {
  const kind = useSyncExternalStore(howToDraw.subscribe, howToDraw.snapshot);
  const place = useRef<Place | null>(null);
  // When the Photo board takes over, the last picture of the 3D board lies over it until all its trains stand. So nobody sees the change.
  const [over, setOver] = useState(kind === '3d');
  const [fading, setFading] = useState(false);
  if (kind === '3d' && (!over || fading)) { setOver(true); setFading(false); }
  useEffect(() => {
    if (!fading) return;
    const timer = setTimeout(() => { setOver(false); place.current = null; }, FADE_MS);
    return () => clearTimeout(timer);
  }, [fading]);
  const onStanding = useCallback(() => setFading(true), []);
  return (
    <>
      {kind === 'photo' ? <PhotoBoard {...props} place={place} onStanding={onStanding} /> : null}
      {over ? (
        <div style={{ position: 'absolute', inset: 0, opacity: fading ? 0 : 1, transition: fading ? `opacity ${FADE_MS}ms` : 'none', pointerEvents: kind === 'photo' ? 'none' : undefined }}>
          <OverPhoto {...props} place={place} still={kind === 'photo'} />
        </div>
      ) : null}
    </>
  );
}

/** The 3D board. The small Photo holds its place until it is ready and has faded in, and while the graphics card is away. */
function OverPhoto({ place, still, ...props }: StageProps & { place: RefObject<Place | null>; still: boolean }) {
  const [ready, setReady] = useState(false);
  const [covered, setCovered] = useState(false);
  // The Game goes on in the same place: only the picture changes.
  const onTooSlow = useCallback(() => {
    if (howToDraw.asked()) return false;
    howToDraw.show('photo', true);
    return true;
  }, []);
  const onLost = useCallback(() => howToDraw.show('photo', false), []);
  return (
    <>
      {ready && covered ? null : <SmallPhoto {...props} />}
      <IfItFails onFail={onLost}>
        <div className="stage-3d" style={{ position: 'absolute', inset: 0, opacity: ready ? 1 : 0, transition: 'opacity .5s' }} onTransitionEnd={() => setCovered(ready)}>
          <Stage3D {...props} place={place} still={still} onReady={setReady} onTooSlow={onTooSlow} onLost={onLost} />
        </div>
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
