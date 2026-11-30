// The one shape of an HTTP error answer: JSON `{ "error": "…" }` (PROTOCOL.md).

/** The answer for a Room code with no Room, from the Worker and the Durable Object alike. */
export const NO_SUCH_ROOM = 'No such Room.';

export function errorResponse(status: number, message: string): Response {
  return Response.json({ error: message }, { status });
}
