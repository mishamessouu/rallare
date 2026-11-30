// The messages between a client and the Room server (Rooms context). The
// words follow apps/server/GLOSSARY.md. PROTOCOL.md describes the messages in
// words; this file is the source of truth for their shape.

import type { Action, Card, FinalScore, GameEvent, GameMap, PlayerId, PlayerView, RuleErrorCode } from '@rallare/engine';
import { CARD_COLORS } from '@rallare/engine';

/** The protocol version in `welcome`. A breaking change to a message raises it. */
export const PROTOCOL_VERSION = 1;

/** The Seats at the table, by index. */
export const SEAT_INDEXES = [0, 1, 2, 3] as const;
export type SeatIndex = (typeof SEAT_INDEXES)[number];
export const SEAT_COUNT = SEAT_INDEXES.length;
/** The fewest seated Guests that can start a Game. */
export const MIN_SEATED = 2;

export const NAME_MAX = 24;
export const GUESTS_MAX = 12;
export const MESSAGE_MAX_BYTES = 16 * 1024;
export const REF_MAX = 64;
/** A heartbeat. The runtime answers PING with PONG without waking the Room; the text must be exact. */
export const PING = '{"type":"ping"}';
export const PONG = '{"type":"pong"}';

/**
 * Five letters that name a Room; PROTOCOL.md gives the format. Only
 * newRoomCode and parseRoomCode in room-code.ts make one, so a RoomCode
 * is always checked and in capitals. On the wire it is a plain string.
 */
export type RoomCode = string & { readonly __brand: 'RoomCode' };
/** A Guest in a Room: somebody who said hello, with or without a Seat. Not a Player. */
export type GuestId = string;
/** The secret that brings a Guest back to the same Guest and Seat. */
export type GuestToken = string;
export type RoomStatus = 'waiting' | 'playing' | 'ended';

export interface SeatInfo {
  index: SeatIndex;
  color: string;
  /** The Rules' id for the Player in this Seat. It names the Seat in views, events, and scores. */
  playerId: PlayerId;
  /** The Guest in this Seat, or null when it is empty. */
  guestId: GuestId | null;
}

export interface GuestInfo {
  id: GuestId;
  name: string;
  connected: boolean;
  seat: SeatIndex | null;
}

/** The public state of a Room. Every Guest in the Room receives it. */
export interface RoomInfo {
  code: RoomCode;
  status: RoomStatus;
  /** The Host: the earliest-joined connected Guest. Null when nobody is connected. */
  hostId: GuestId | null;
  seats: SeatInfo[];
  guests: GuestInfo[];
  /** The Final scores. Null unless the status is `ended`. */
  scores: FinalScore[] | null;
}

// ---- Client to server ----

export type ClientMessageBody =
  | { type: 'hello'; name: string; token?: GuestToken }
  | { type: 'sit'; seat: SeatIndex }
  | { type: 'leaveSeat' }
  | { type: 'clearSeat'; seat: SeatIndex }
  | { type: 'start' }
  | { type: 'action'; action: Action };

/** `ref` is any short string the client picks. An error about the message echoes it. */
export type ClientMessage = ClientMessageBody & { ref?: string };
export type HelloMessage = Extract<ClientMessage, { type: 'hello' }>;

// ---- Server to client ----

export type ErrorCode =
  | 'badMessage'
  | 'helloFirst'
  | 'badName'
  | 'roomFull'
  | 'badSeat'
  | 'seatTaken'
  | 'notSeated'
  | 'notHost'
  | 'wrongStatus'
  | 'tooFewSeated'
  | 'illegalAction'
  | 'serverError';

/** Why a request failed. An `illegalAction` always carries the Rule error code, which the Board translates. */
export type ErrorReason = { code: Exclude<ErrorCode, 'illegalAction'> } | { code: 'illegalAction'; rule: RuleErrorCode };

export type ErrorMessage = { type: 'error'; message: string; ref?: string } & ErrorReason;

/** The error message for a request; `ref` is echoed when the request had one. */
export function errorMessage(reason: ErrorReason, message: string, ref?: string): ErrorMessage {
  const body: ErrorMessage = { type: 'error', ...reason, message };
  if (ref !== undefined) body.ref = ref;
  return body;
}

/**
 * What one accepted Action means for one Guest: the Game events they may see.
 * A Guest in a Seat also gets their own Player view and their legal Actions,
 * always the two together. With no events, it gives a seated Guest the current
 * Game (at the start and after hello).
 */
export type Update =
  | { type: 'update'; events: GameEvent[]; view?: never; legal?: never }
  | { type: 'update'; events: GameEvent[]; view: PlayerView; legal: Action[] };

export type ServerMessage =
  | { type: 'welcome'; protocol: typeof PROTOCOL_VERSION; guestId: GuestId; token: GuestToken; room: RoomInfo; map: GameMap }
  | { type: 'room'; room: RoomInfo }
  | Update
  /** The runtime's answer to exactly `{"type":"ping"}`; see PING and PONG. */
  | { type: 'pong' }
  | ErrorMessage;

// ---- Parsing ----

/** Why the input is not what a parse step wanted. */
type ParseFailure = { ok: false; error: string };

/** One parse step: the parsed value, or why the input is not one. */
type Parsed<T> = { ok: true; value: T } | ParseFailure;

/** What the parser makes of one frame. A failure carries the request's `ref` when the parser could read it. */
export type ParseResult = { ok: true; message: ClientMessage } | (ParseFailure & { ref?: string });

const parsed = <T>(value: T): Parsed<T> => ({ ok: true, value });
const failed = (error: string): ParseFailure => ({ ok: false, error });

// Sanity bounds only: they keep junk small. The Rules decide what is legal.
/** The highest Market index the parser lets through. */
const MARKET_INDEX_MAX = 15;
/** The most Destination ticket ids in one keepTickets. */
const TICKET_IDS_MAX = 16;
/** The longest Route id or Destination ticket id. */
const ID_LENGTH_MAX = 64;
/** The longest Guest token; a longer one is not a token the server gave, so it is ignored. */
const TOKEN_LENGTH_MAX = 64;
/** The most Train cards of one colour in a claimRoute. */
const CARD_COUNT_MAX = 1000;
/** How much of an unknown Train card name an error message repeats. */
const ERROR_PREVIEW_LENGTH = 32;
/**
 * The UTF-8 size of a text, as the runtime sends it. A lone surrogate counts
 * 3 bytes, the size of the replacement character it is encoded as.
 */
function utf8Bytes(text: string): number {
  let bytes = 0;
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return bytes;
}

/** Every Train card. The check below fails typecheck if the engine's Card type changes. */
const CARDS = [...CARD_COLORS, 'wild'] as const;
type Same<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
const cardsCoverEveryCard: Same<(typeof CARDS)[number], Card> = true;
void cardsCoverEveryCard;

type Fields = Record<string, unknown>;

/**
 * Turns one raw frame from a Connection into a ClientMessage, or says why it
 * cannot. Every `badMessage` comes from here: binary frames, frames over
 * MESSAGE_MAX_BYTES, and bad shapes. It checks the shape only; the Room and
 * the Rules decide what is allowed. The result holds only known fields, so
 * nothing extra reaches the Rules.
 */
export function parseClientMessage(frame: string | ArrayBuffer): ParseResult {
  if (typeof frame !== 'string') return failed('Send text, not binary.');
  // UTF-8 is never shorter than UTF-16 code units, so a long string fails without counting.
  if (frame.length > MESSAGE_MAX_BYTES || utf8Bytes(frame) > MESSAGE_MAX_BYTES) {
    return failed(`A message is at most ${MESSAGE_MAX_BYTES} bytes.`);
  }
  let data: unknown;
  try {
    data = JSON.parse(frame);
  } catch {
    return failed('The message is not JSON.');
  }
  if (!isObject(data)) return failed('The message is not a JSON object.');

  let ref: string | undefined;
  if (data.ref !== undefined && data.ref !== null) {
    // Characters are code points, so an emoji counts once.
    if (typeof data.ref !== 'string' || [...data.ref].length > REF_MAX) return failed(`ref must be a string of at most ${REF_MAX} characters.`);
    ref = data.ref;
  }
  const body = parseBody(data);
  const withRef = ref === undefined ? {} : { ref };
  return body.ok ? { ok: true, message: { ...body.value, ...withRef } } : { ...body, ...withRef };
}

function parseBody(data: Fields): Parsed<ClientMessageBody> {
  switch (data.type) {
    case 'hello': {
      if (typeof data.name !== 'string') return failed('hello needs a name.');
      const token = data.token;
      if (token !== undefined && token !== null && typeof token !== 'string') return failed('token must be a string.');
      // No token, null, "", or a token longer than any the server gives: all mean a new Guest.
      if (!isNonEmptyStringWithin(token, TOKEN_LENGTH_MAX)) return parsed({ type: 'hello', name: data.name });
      return parsed({ type: 'hello', name: data.name, token });
    }
    case 'sit':
    case 'clearSeat':
      if (!isSeatIndex(data.seat)) return failed(`seat must be a whole number from 0 to ${SEAT_COUNT - 1}.`);
      return parsed({ type: data.type, seat: data.seat });
    case 'leaveSeat':
    case 'start':
      return parsed({ type: data.type });
    case 'action': {
      const action = parseAction(data.action);
      return action.ok ? parsed({ type: 'action', action: action.value }) : action;
    }
    default:
      return failed('Unknown message type.');
  }
}

/** One parser for each Action type, so a new `Action['type']` in the engine fails typecheck here. */
type ActionParsers = { [K in Action['type']]: (data: Fields) => Parsed<Extract<Action, { type: K }>> };

const ACTION_PARSERS = {
  drawDeck: () => parsed({ type: 'drawDeck' }),
  drawTickets: () => parsed({ type: 'drawTickets' }),
  drawMarket: (data) => {
    if (!isWholeNumberUpTo(data.index, MARKET_INDEX_MAX)) return failed('drawMarket needs a market index.');
    return parsed({ type: 'drawMarket', index: data.index });
  },
  keepTickets: (data) => {
    const ids = data.ticketIds;
    if (!Array.isArray(ids) || ids.length > TICKET_IDS_MAX || !ids.every((id) => isNonEmptyStringWithin(id, ID_LENGTH_MAX))) {
      return failed('keepTickets needs a list of Destination ticket ids.');
    }
    return parsed({ type: 'keepTickets', ticketIds: [...ids] });
  },
  claimRoute: (data) => {
    if (!isNonEmptyStringWithin(data.routeId, ID_LENGTH_MAX)) return failed('claimRoute needs a routeId.');
    if (!isObject(data.cards)) return failed('claimRoute needs cards.');
    const cards: Partial<Record<Card, number>> = {};
    for (const [card, count] of Object.entries(data.cards)) {
      if (!isCard(card)) return failed(`Unknown Train card: ${card.slice(0, ERROR_PREVIEW_LENGTH)}.`);
      if (!isWholeNumberUpTo(count, CARD_COUNT_MAX)) return failed('Train card counts must be whole numbers.');
      cards[card] = count;
    }
    return parsed({ type: 'claimRoute', routeId: data.routeId, cards });
  },
} satisfies ActionParsers;

function parseAction(data: unknown): Parsed<Action> {
  if (!isObject(data)) return failed('action must be an object.');
  const type = data.type;
  if (typeof type !== 'string' || !Object.hasOwn(ACTION_PARSERS, type)) return failed('Unknown action type.');
  return ACTION_PARSERS[type as Action['type']](data);
}

function isObject(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyStringWithin(value: unknown, maxLength: number): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= maxLength;
}

/** A whole number from 0 to `max`. */
function isWholeNumberUpTo(value: unknown, max: number): value is number {
  return Number.isInteger(value) && (value as number) >= 0 && (value as number) <= max;
}

function isSeatIndex(value: unknown): value is SeatIndex {
  return (SEAT_INDEXES as readonly unknown[]).includes(value);
}

function isCard(value: string): value is Card {
  return (CARDS as readonly string[]).includes(value);
}
