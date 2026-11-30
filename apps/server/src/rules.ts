// The seam between Rooms and Rules (ADR-0001). Rooms calls the Rules only
// through this interface: `setup`, `apply`, `view`, `legalActions`, and
// `score` from @rallare/engine. Until the engine has them all (#2, #6, #10),
// the server runs the stand-in in stub-rules.ts. Then pass the engine itself:
// `rules: engine` with `import * as engine from '@rallare/engine'`. The rules
// version comes from the Game state that `setup` returns.

import type * as engine from '@rallare/engine';

/** The Rules interface, exactly as @rallare/engine exports it. */
export type Rules = Pick<typeof engine, 'setup' | 'apply' | 'view' | 'legalActions' | 'score'>;
