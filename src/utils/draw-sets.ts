/**
 * Playing cards and dominoes: what a full set holds, and how to draw from it.
 *
 * A card or tile is kept as a short text, the same text that is saved in the
 * note:
 *
 *   "K♥", "10♠", "Red Joker"   a card: its rank and suit, or a joker
 *   "3-5", "0-0"               a domino tile: the dots on its two halves
 *
 * Unlike dice, a set holds every card or tile only once. So a draw never has
 * the same one twice.
 */

/** What can be drawn. The letter after the `d` tells which: `dC`, `dD` */
export type DrawKind = "cards" | "dominoes";

// ---------------------------------------------------------------------------
// Cards
// ---------------------------------------------------------------------------

export type Suit = "♠" | "♥" | "♦" | "♣";

const SUIT_NAMES: Record<Suit, string> = {
  "♠": "spades",
  "♥": "hearts",
  "♦": "diamonds",
  "♣": "clubs",
};

const SUITS = Object.keys(SUIT_NAMES) as Suit[];

const RANKS = [
  ...["A", "2", "3", "4", "5", "6", "7", "8", "9", "10"],
  ...["J", "Q", "K"],
];

/** The ranks that are written as a letter */
const RANK_NAMES: Record<string, string> = {
  A: "Ace",
  J: "Jack",
  Q: "Queen",
  K: "King",
};

export const RED_JOKER = "Red Joker";
export const BLACK_JOKER = "Black Joker";

/** The number of cards in a deck, which is also how the deck is written */
export const DECK = 52;
export const DECK_WITH_JOKERS = 54;

const createDeck = (cardCount: number): string[] => {
  const cards = SUITS.flatMap((suit) => RANKS.map((rank) => rank + suit));

  return cardCount === DECK_WITH_JOKERS
    ? [...cards, RED_JOKER, BLACK_JOKER]
    : cards;
};

export const isJoker = (card: string): boolean => card.endsWith("Joker");

/** "10♠" → rank "10" and suit "♠". Not for jokers, which have neither. */
export const splitCard = (card: string): { rank: string; suit: Suit } => ({
  rank: card.slice(0, -1),
  suit: card.slice(-1) as Suit,
});

/** Whether a card is red: hearts, diamonds and one of the jokers */
export const isRedCard = (card: string): boolean =>
  card === RED_JOKER || card.endsWith("♥") || card.endsWith("♦");

/** "K♥" → "King of hearts" */
const describeCard = (card: string): string => {
  if (isJoker(card)) {
    return card;
  }

  const { rank, suit } = splitCard(card);

  return `${RANK_NAMES[rank] ?? rank} of ${SUIT_NAMES[suit]}`;
};

/** The letters that can be typed instead of the suits: "KH" is "K♥" */
const SUIT_LETTERS: Record<string, Suit> = {
  S: "♠",
  H: "♥",
  D: "♦",
  C: "♣",
};

/** Bring a card that was typed by hand into the usual form: "kh" → "K♥" */
const tidyCard = (text: string): string => {
  if (/joker/i.test(text)) {
    return /red/i.test(text) ? RED_JOKER : BLACK_JOKER;
  }

  // Phones may add an invisible character that turns the suit into an emoji
  const card = text.replace("\uFE0F", "").toUpperCase();
  const suit = card.slice(-1);

  return card.slice(0, -1) + (SUIT_LETTERS[suit] ?? suit);
};

// ---------------------------------------------------------------------------
// Dominoes
// ---------------------------------------------------------------------------

/**
 * Domino sets are named after their highest tile: a double-six set goes up to
 * the tile with six dots on both halves.
 */
export const DOUBLE_SIX = 6;
export const DOUBLE_NINE = 9;
export const DOUBLE_TWELVE = 12;

const createDominoSet = (highestDots: number): string[] => {
  const tiles: string[] = [];

  for (let left = 0; left <= highestDots; left++) {
    // Starting at `left` leaves out 5-3, which is the same tile as 3-5
    for (let right = left; right <= highestDots; right++) {
      tiles.push(`${left}-${right}`);
    }
  }

  return tiles;
};

/** "3-5" → [3, 5] */
export const splitTile = (tile: string): [number, number] => {
  const [left, right] = tile.split("-");

  return [parseInt(left), parseInt(right)];
};

/** The same tile, turned around: "3-5" → "5-3" */
const turnTile = (tile: string): string => {
  const [left, right] = splitTile(tile);

  return `${right}-${left}`;
};

// ---------------------------------------------------------------------------
// Drawing
// ---------------------------------------------------------------------------

/** Every card of a deck, or every tile of a domino set */
export const createFullSet = (kind: DrawKind, set: number): string[] =>
  kind === "cards" ? createDeck(set) : createDominoSet(set);

/** What is left of a full set after these cards or tiles were taken out */
export const remainingItems = (
  kind: DrawKind,
  set: number,
  drawnItems: string[],
): string[] => {
  const drawn = new Set(drawnItems);

  // A tile may have been turned around when it was drawn
  if (kind === "dominoes") {
    drawnItems.forEach((tile) => drawn.add(turnTile(tile)));
  }

  return createFullSet(kind, set).filter((item) => !drawn.has(item));
};

/**
 * Draw cards or tiles at random. Every one that is drawn is taken out, so
 * nothing is drawn twice. When there are too few, all of them are drawn.
 */
export const drawItems = (
  kind: DrawKind,
  availableItems: string[],
  count: number,
): string[] => {
  const remaining = [...availableItems];
  const drawn: string[] = [];

  while (drawn.length < count && remaining.length > 0) {
    const position = Math.floor(Math.random() * remaining.length);
    const [item] = remaining.splice(position, 1);

    // A real tile can come up either way around, so half of them are turned
    const isTurned = kind === "dominoes" && Math.random() < 0.5;
    drawn.push(isTurned ? turnTile(item) : item);
  }

  return drawn;
};

// ---------------------------------------------------------------------------
// Reading and describing
// ---------------------------------------------------------------------------

/**
 * How one card or tile can be written, as a regular expression source without
 * capture groups. Cards can also be typed with letters: `KH`, `10s`.
 */
export const CARD_SYNTAX =
  "(?:(?:10|[2-9AJQKajqk])[♠♥♦♣SHDCshdc]\\uFE0F?|(?:Red |Black )?Joker)";

export const TILE_SYNTAX = "(?:1[0-2]|\\d)-(?:1[0-2]|\\d)";

/** Read a saved list of cards or tiles: "K♥, 7♠" → ["K♥", "7♠"] */
export const parseItems = (kind: DrawKind, text: string): string[] => {
  const items = text
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item.length > 0);

  return kind === "cards" ? items.map(tidyCard) : items;
};

/**
 * Cards or tiles in words, for the tooltip: "King of hearts, 7 of spades", or
 * "3-5, 0-2 (10 in total)"
 */
export const describeItems = (kind: DrawKind, items: string[]): string => {
  if (kind === "cards") {
    return items.map(describeCard).join(", ");
  }

  const total = items
    .flatMap(splitTile)
    .reduce((sum, dotCount) => sum + dotCount, 0);

  return `${items.join(", ")} (${total} in total)`;
};
