/**
 * The pictures of playing cards and domino tiles.
 *
 * They are drawn in the color of the text around them, like dice. The marks on
 * them (ranks, suits, dots) have the color of the note's background.
 *
 * The suits are drawn as shapes instead of typed as characters, because phones
 * show a typed "♥" as an emoji.
 */

import { isJoker, splitCard, splitTile, Suit } from "../../utils";

/** The width and height of a picture. At normal text size, 1 is 1 pixel. */
export type PictureSize = { width: number; height: number };

/** A card inside a line of text: the rank and the suit side by side */
export const CARD_IN_LINE: PictureSize = { width: 34, height: 22 };

/** A large card, upright like a real one: the rank above the suit */
export const UPRIGHT_CARD: PictureSize = { width: 40, height: 56 };

export const DOMINO_TILE: PictureSize = { width: 46, height: 22 };

/** How round the corners are */
const CORNER_RADIUS = 4;

/** From the edge of a face-down card or tile to the frame on its back */
const FRAME_DISTANCE = 3.25;

/** How big text has to be to look as large as the text around the picture */
const TEXT_SIZE = 16;

/**
 * About how high a capital letter or digit is, compared to its font size. Used
 * to put it in the middle, because SVG text is placed by its bottom line.
 */
const CAPITAL_HEIGHT = 0.725;

/** The suits and the joker's star, each in a box of 100 by 100 */
const SUIT_PATHS: Record<Suit, string> = {
  "♠":
    "M50 4C60 25 94 40 94 62C94 75 84 83 74 83C66 83 59 79 55 73" +
    "C56 83 59 91 65 97H35C41 91 44 83 45 73C41 79 34 83 26 83" +
    "C16 83 6 75 6 62C6 40 40 25 50 4Z",
  "♥":
    "M50 93C20 68 4 50 4 31C4 16 15 7 28 7C38 7 46 12 50 21" +
    "C54 12 62 7 72 7C85 7 96 16 96 31C96 50 80 68 50 93Z",
  "♦":
    "M50 0C58 19 74 38 92 50C74 62 58 81 50 100" +
    "C42 81 26 62 8 50C26 38 42 19 50 0Z",
  "♣":
    "M50 4A22 22 0 0 1 68 39A22 22 0 1 1 55 74C56 84 59 91 65 97" +
    "H35C41 91 44 84 45 74A22 22 0 1 1 32 39A22 22 0 0 1 50 4Z",
};

const STAR_PATH = "M50 3L63 36L98 38L71 60L80 95L50 76L20 95L29 60L2 38L37 36Z";

const PATH_BOX_SIZE = 100;

/**
 * Where the dots of a domino half are. The places are numbered like this:
 *
 *   0 1 2
 *   3 4 5
 *   6 7 8
 */
const DOT_PLACES: number[][] = [
  [],
  [4],
  [2, 6],
  [2, 4, 6],
  [0, 2, 6, 8],
  [0, 2, 4, 6, 8],
  [0, 2, 3, 5, 6, 8],
  [0, 2, 3, 4, 5, 6, 8],
  [0, 1, 2, 3, 5, 6, 7, 8],
  [0, 1, 2, 3, 4, 5, 6, 7, 8],
];

/** More dots than this don't fit, so the tile shows numbers instead */
export const MOST_DOTS = DOT_PLACES.length - 1;

/** From the middle of one dot to the next */
const DOT_DISTANCE = 5.6;

/** The dots get a bit smaller when many of them are close together */
const DOT_RADIUS = 2.2;
const SMALL_DOT_RADIUS = 2;
const MOST_LARGE_DOTS = 6;

// ---------------------------------------------------------------------------
// Parts of a picture
// ---------------------------------------------------------------------------

/** The card or tile itself, without anything on it */
const addBody = (svgEl: SVGElement, { width, height }: PictureSize) => {
  svgEl.createSvg("rect", {
    cls: "srt-draw-body",
    attr: { width, height, rx: CORNER_RADIUS },
  });
};

/** The frame on the back of a card or tile, to show that it is face down */
const addFrame = (svgEl: SVGElement, { width, height }: PictureSize) => {
  svgEl.createSvg("rect", {
    cls: "srt-draw-line",
    attr: {
      x: FRAME_DISTANCE,
      y: FRAME_DISTANCE,
      width: width - 2 * FRAME_DISTANCE,
      height: height - 2 * FRAME_DISTANCE,
      rx: 1.5,
    },
  });
};

type TextOptions = {
  /** The middle of the text */
  centerX: number;
  centerY: number;

  fontSize?: number;

  /** Squeeze or stretch the text to this width */
  width?: number;
};

const addText = (
  svgEl: SVGElement,
  text: string,
  { centerX, centerY, fontSize = TEXT_SIZE, width }: TextOptions,
) => {
  const textEl = svgEl.createSvg("text", {
    cls: "srt-draw-mark",
    attr: {
      x: centerX,
      y: centerY + (fontSize * CAPITAL_HEIGHT) / 2,
      "font-size": fontSize,
      "text-anchor": "middle",
    },
  });

  if (width !== undefined) {
    textEl.setAttribute("textLength", `${width}`);
    textEl.setAttribute("lengthAdjust", "spacingAndGlyphs");
  }

  textEl.textContent = text;
};

/** A suit or a star, with its middle at this point */
const addShape = (
  svgEl: SVGElement,
  path: string,
  centerX: number,
  centerY: number,
  size: number,
) => {
  const left = centerX - size / 2;
  const top = centerY - size / 2;
  const scale = size / PATH_BOX_SIZE;

  svgEl.createSvg("path", {
    cls: "srt-draw-mark",
    attr: {
      d: path,
      transform: `translate(${left} ${top}) scale(${scale})`,
    },
  });
};

/** How long the lines of the plus are */
const PLUS_SIZE = 10;

/**
 * Draw the place where the next card or tile will be. The stylesheet makes it
 * lighter than a real one (see .srt-draw-next).
 */
export const drawNextPlace = (
  svgEl: SVGElement,
  size: PictureSize,
  hasPlus: boolean,
) => {
  addBody(svgEl, size);

  if (!hasPlus) {
    return;
  }

  const left = (size.width - PLUS_SIZE) / 2;
  const top = (size.height - PLUS_SIZE) / 2;
  const middle = PLUS_SIZE / 2;

  svgEl.createSvg("path", {
    cls: "srt-draw-plus",
    attr: {
      d: `M${middle} 0V${PLUS_SIZE}M0 ${middle}H${PLUS_SIZE}`,
      transform: `translate(${left} ${top})`,
    },
  });
};

// ---------------------------------------------------------------------------
// Cards
// ---------------------------------------------------------------------------

/** Draw a card, or its back when there is no card yet */
export const drawCard = (
  svgEl: SVGElement,
  card: string | undefined,
  size: PictureSize,
) => {
  addBody(svgEl, size);

  const centerX = size.width / 2;
  const centerY = size.height / 2;
  const isUpright = size.height > size.width;

  if (card === undefined) {
    addFrame(svgEl, size);
    addShape(svgEl, SUIT_PATHS["♦"], centerX, centerY, isUpright ? 14 : 8);
  } else if (isJoker(card)) {
    addShape(svgEl, STAR_PATH, centerX, centerY, isUpright ? 26 : 16);
  } else if (isUpright) {
    addRankAboveSuit(svgEl, card, size);
  } else {
    addRankBesideSuit(svgEl, card, size);
  }
};

const addRankBesideSuit = (
  svgEl: SVGElement,
  card: string,
  { width, height }: PictureSize,
) => {
  const { rank, suit } = splitCard(card);
  const centerY = height / 2;

  // The 10 is the only rank with two characters. It gets less space around it,
  // so that all cards can have the same width.
  const isTen = rank.length > 1;
  const rankWidth = isTen ? 17.5 : 11;
  const gap = isTen ? 1.5 : 2;
  const suitSize = 11;

  const left = (width - rankWidth - gap - suitSize) / 2;

  addText(svgEl, rank, {
    centerX: left + rankWidth / 2,
    centerY,
    width: isTen ? rankWidth : undefined,
  });

  const suitCenterX = left + rankWidth + gap + suitSize / 2;
  addShape(svgEl, SUIT_PATHS[suit], suitCenterX, centerY, suitSize);
};

const addRankAboveSuit = (
  svgEl: SVGElement,
  card: string,
  { width }: PictureSize,
) => {
  const { rank, suit } = splitCard(card);
  const centerX = width / 2;

  addText(svgEl, rank, { centerX, centerY: 16, fontSize: 22 });
  addShape(svgEl, SUIT_PATHS[suit], centerX, 39, 18);
};

// ---------------------------------------------------------------------------
// Dominoes
// ---------------------------------------------------------------------------

/**
 * Draw a domino tile, or its back when there is no tile yet. A blank tile
 * (0-0) still has the line in the middle, and the back has a frame instead.
 */
export const drawTile = (
  svgEl: SVGElement,
  tile: string | undefined,
  showNumbers: boolean,
) => {
  const { width, height } = DOMINO_TILE;
  addBody(svgEl, DOMINO_TILE);

  if (tile === undefined) {
    addFrame(svgEl, DOMINO_TILE);
    return;
  }

  svgEl.createSvg("path", {
    cls: "srt-draw-line",
    attr: { d: `M${width / 2} 4V${height - 4}` },
  });

  const halves = splitTile(tile);
  const needsNumbers = showNumbers || Math.max(...halves) > MOST_DOTS;

  halves.forEach((dotCount, index) => {
    // The middle of the left half, or of the right half
    const centerX = index === 0 ? width / 4 : (width * 3) / 4;
    const centerY = height / 2;

    if (needsNumbers) {
      addText(svgEl, `${dotCount}`, {
        centerX,
        centerY,
        width: dotCount > 9 ? 16.5 : undefined,
      });
    } else {
      addDots(svgEl, dotCount, centerX, centerY);
    }
  });
};

const addDots = (
  svgEl: SVGElement,
  dotCount: number,
  centerX: number,
  centerY: number,
) => {
  const radius = dotCount > MOST_LARGE_DOTS ? SMALL_DOT_RADIUS : DOT_RADIUS;

  for (const place of DOT_PLACES[dotCount]) {
    // -1, 0 or 1: left, middle or right, and top, middle or bottom
    const column = (place % 3) - 1;
    const row = Math.floor(place / 3) - 1;

    svgEl.createSvg("circle", {
      cls: "srt-draw-mark",
      attr: {
        cx: centerX + column * DOT_DISTANCE,
        cy: centerY + row * DOT_DISTANCE,
        r: radius,
      },
    });
  }
};
