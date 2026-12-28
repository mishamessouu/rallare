// A part of the page that comes in its own file. Like React's `lazy`, but it
// shows the moment it has arrived: Suspense holds everything back for 300 ms.
import { useEffect, useState, type ComponentType } from 'react';

/** Shows nothing until the file is here. If it does not come, the error goes to the page around it (safety.tsx). */
export function later<P extends object>(load: () => Promise<ComponentType<P>>): ComponentType<P> {
  let Part: ComponentType<P> | null = null;
  return function Later(props: P) {
    const [, arrived] = useState(false);
    useEffect(() => {
      if (Part) return;
      let gone = false;
      load().then((part) => { Part = part; if (!gone) arrived(true); }, (error: unknown) => { if (!gone) arrived(() => { throw error; }); });
      return () => { gone = true; };
    }, []);
    return Part ? <Part {...props} /> : null;
  };
}
