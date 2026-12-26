// Start a Game: the work behind `setup` in game.ts. Implementation, not interface.
import { DEFAULT_RULES, FIXED_RULES, RULES_VERSION } from './rules.js';
import { fillMarket } from './market.js';
import { isSeed, nextInt, seedRng, shuffle } from './random.js';
import { CARD_COLORS, type Card, type GameConfig, type GameState, type Hand, type PlayerState, type RulesConfig, type TicketId } from './types.js';

const MIN_PLAYERS = FIXED_RULES.minPlayers;
const MAX_PLAYERS = FIXED_RULES.maxPlayers;

export function setupGame(config: GameConfig): GameState {
  const rules = clone({ ...DEFAULT_RULES, ...config.rules });
  validate(config, rules);
  // Copy the inputs so the Game state shares nothing with the caller's config.
  const map = clone(config.map);
  let rng = seedRng(config.seed);

  let deck: Card[];
  let ticketPile: TicketId[];
  [deck, rng] = shuffle(fullDeck(rules.cardsPerColor, rules.wildCards), rng);
  [ticketPile, rng] = shuffle(map.tickets.map(t => t.id), rng);

  // Deal from the top: deck[0] and ticketPile[0].
  const players: PlayerState[] = config.seats.map(seat => {
    const hand = emptyHand();
    for (const card of deck.splice(0, rules.startingHand)) hand[card]++;
    return {
      id: seat.id,
      name: seat.name,
      color: seat.color,
      trainPieces: rules.trainPieces,
      hand,
      tickets: [],
      pendingTickets: ticketPile.splice(0, rules.startingTickets.draw),
      routeScore: 0,
    };
  });

  const piles = fillMarket({ deck, discard: [], market: [], rng }, rules);
  let current: number;
  [current, rng] = nextInt(piles.rng, players.length);

  return {
    rulesVersion: RULES_VERSION,
    map,
    rules,
    rng,
    phase: 'choosingTickets',
    players,
    current,
    deck: piles.deck,
    discard: piles.discard,
    market: piles.market,
    ticketPile,
    claims: {},
    drawsThisTurn: 0,
    finalTurnsLeft: null,
  };
}

/** Throw a clear Error for a config that cannot start a Game. */
function validate(config: GameConfig, rules: RulesConfig): void {
  const { seats, seed, map } = config;
  if (!isSeed(seed)) throw new Error('the Seed must be 32 lowercase hex digits, or a whole number');
  if (seats.length < MIN_PLAYERS || seats.length > MAX_PLAYERS) {
    throw new Error(`a Game needs ${MIN_PLAYERS} to ${MAX_PLAYERS} Seats, got ${seats.length}`);
  }
  const ids = new Set<string>();
  for (const seat of seats) {
    if (seat.id === '') throw new Error('a Seat id must not be empty');
    if (ids.has(seat.id)) throw new Error(`the Seat id ${seat.id} is used more than once`);
    ids.add(seat.id);
  }
  validateRules(rules);
  const ticketsNeeded = seats.length * rules.startingTickets.draw;
  if (map.tickets.length < ticketsNeeded) {
    throw new Error(`the Map has ${map.tickets.length} Destination tickets, and ${seats.length} Players need ${ticketsNeeded}`);
  }
  const cards = CARD_COLORS.length * rules.cardsPerColor + rules.wildCards;
  const cardsNeeded = seats.length * rules.startingHand + rules.marketSize;
  if (cards < cardsNeeded) {
    throw new Error(`the rules make ${cards} Train cards, and setup needs ${cardsNeeded}`);
  }
}

/** Every number in the rules config must be a whole number a Game can use. */
function validateRules(rules: RulesConfig): void {
  const counts = ['trainPieces', 'cardsPerColor', 'wildCards', 'startingHand', 'marketSize',
    'marketWildLimit', 'finalRoundAt', 'longestLineBonus'] as const;
  for (const key of counts) wholeNumber(`rules.${key}`, rules[key]);
  if (rules.marketSize < 1) throw new Error(`rules.marketSize must be 1 or more, got ${rules.marketSize}`);
  for (const key of ['startingTickets', 'ticketDraw'] as const) {
    const { draw, keepAtLeast } = rules[key];
    wholeNumber(`rules.${key}.draw`, draw);
    wholeNumber(`rules.${key}.keepAtLeast`, keepAtLeast);
    if (draw < 1) throw new Error(`rules.${key}.draw must be 1 or more, got ${draw}`);
    // A Player who must keep more tickets than they drew could never finish choosing.
    if (keepAtLeast > draw) {
      throw new Error(`rules.${key}.keepAtLeast (${keepAtLeast}) is more than rules.${key}.draw (${draw})`);
    }
  }
  for (const [length, points] of Object.entries(rules.routePoints)) wholeNumber(`rules.routePoints[${length}]`, points);
}

function wholeNumber(name: string, value: number): void {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error(`${name} must be a whole number of 0 or more, got ${value}`);
}

function fullDeck(cardsPerColor: number, wildCards: number): Card[] {
  const deck: Card[] = [];
  for (const color of CARD_COLORS) for (let i = 0; i < cardsPerColor; i++) deck.push(color);
  for (let i = 0; i < wildCards; i++) deck.push('wild');
  return deck;
}

function emptyHand(): Hand {
  const hand = { wild: 0 } as Hand;
  for (const color of CARD_COLORS) hand[color] = 0;
  return hand;
}

/** The Game state is plain JSON, so a JSON round trip is a full copy. */
function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}
