/**
 * Draws: playing cards or dominoes from a shuffled set. Click to draw.
 *
 *   `dC`                    a card that hasn't been drawn yet
 *   `3dC: K♥, 7♠, 10♦`      three cards from the same deck
 *   `dC54`                  a card from a deck with two jokers (54 cards)
 *   `dD: 3-5`               a domino from a double-six set
 *   `2dD9`, `2dD12`         two dominoes from a double-nine or -twelve set
 *   `dC,blue,56: A♠`        blue, 56 pixels high
 *   `!dC: A♠`               locked
 *
 * It is written like dice, but works like a real deck: every card is in there
 * once, so cards that are drawn together are always different. Each click
 * shuffles everything back in first.
 *
 * What is in a set is described in src/utils/draw-sets.ts, and the pictures
 * are in ./draw-shapes.ts.
 */

import { setTooltip } from "obsidian";
import {
  CARD_SYNTAX,
  clamp,
  createFullSet,
  createRootElement,
  DECK,
  DECK_WITH_JOKERS,
  describeItems,
  DOUBLE_NINE,
  DOUBLE_SIX,
  DOUBLE_TWELVE,
  drawItems,
  DrawKind,
  isRedCard,
  parseItems,
  remainingItems,
  stopEvent,
  TILE_SYNTAX,
} from "../../utils";
import {
  colorSubmenu,
  parseStyleParameters,
  SizeOptions,
  styleParametersToMarkdown,
  toCssColor,
} from "./appearance";
import {
  CARD_IN_LINE,
  DOMINO_TILE,
  drawCard,
  drawTile,
  PictureSize,
  UPRIGHT_CARD,
} from "./draw-shapes";
import { InteractiveWidget } from "./interactive-widget";
import { createMenu, editMenuEntries, MenuEntry, SEPARATOR } from "./menu";
import { playRollAnimation } from "./roll-animation";
import {
  codeContent,
  LOCK_MARK_SYNTAX,
  matchEveryCodeSpan,
  matchWholeCodeSpan,
  splitStyleParameters,
  STYLE_PARAMETERS_SYNTAX,
} from "./syntax";
import { ClickOrKeyEvent, DomOptions, WidgetOptions } from "./types";

// ---------------------------------------------------------------------------
// Syntax
// ---------------------------------------------------------------------------

const COUNT_SYNTAX = "(?:[1-9]\\d{0,2})?";

const CARDS_NAME_SYNTAX = `dC(?:${DECK}|${DECK_WITH_JOKERS})?`;

const DOMINOES_NAME_SYNTAX = `dD(?:${DOUBLE_SIX}|${DOUBLE_NINE}|${DOUBLE_TWELVE})?`;

/** What was drawn, separated by commas: `: K♥, 7♠` */
const resultSyntax = (itemSyntax: string): string =>
  `(?:(?: = |: ?)${itemSyntax}(?:, ?${itemSyntax})*)?`;

/**
 * Cards with cards as their result, or dominoes with dominoes. Anything else,
 * like `dC: hello`, stays ordinary inline code.
 */
const DRAW_SYNTAX =
  LOCK_MARK_SYNTAX +
  COUNT_SYNTAX +
  "(?:" +
  `${CARDS_NAME_SYNTAX}${STYLE_PARAMETERS_SYNTAX}${resultSyntax(CARD_SYNTAX)}` +
  "|" +
  `${DOMINOES_NAME_SYNTAX}${STYLE_PARAMETERS_SYNTAX}${resultSyntax(TILE_SYNTAX)}` +
  ")";

/** Matches inline code that is a draw: "`3dC`" */
export const DRAW_REGEX = matchWholeCodeSpan(DRAW_SYNTAX);

/** Finds every draw in a line of markdown */
export const DRAW_SEARCH_REGEX = matchEveryCodeSpan(DRAW_SYNTAX);

/**
 * Splits the markdown (without backticks) into its parts. Capture groups:
 * 1 lock mark, 2 count, 3 letter, 4 set, 5 style parameters, 6 what was drawn.
 */
const DRAW_PARTS_REGEX = new RegExp(
  `^(!)?(\\d+)?d([CD])(\\d+)?(${STYLE_PARAMETERS_SYNTAX})(?:(?: = |: ?)(.*))?$`,
);

// ---------------------------------------------------------------------------
// Sets
// ---------------------------------------------------------------------------

/** The set that is used when the markdown doesn't name one */
const DEFAULT_SETS: Record<DrawKind, number> = {
  cards: DECK,
  dominoes: DOUBLE_SIX,
};

/** The sets in the menu of a domino, with how many tiles they have */
const DOMINO_SETS = [
  { title: "Double six", set: DOUBLE_SIX },
  { title: "Double nine", set: DOUBLE_NINE },
  { title: "Double twelve", set: DOUBLE_TWELVE },
];

// ---------------------------------------------------------------------------
// Sizes
// ---------------------------------------------------------------------------

/**
 * How high cards and dominoes are, in pixels. The default fits inside a line
 * of text. It is also the smallest size, because the ranks on the cards
 * shouldn't be smaller than the text around them.
 */
const CARD_SIZES: SizeOptions = {
  minimum: CARD_IN_LINE.height,
  default: CARD_IN_LINE.height,
  small: CARD_IN_LINE.height,
  large: UPRIGHT_CARD.height,
};

const DOMINO_SIZES: SizeOptions = {
  minimum: DOMINO_TILE.height,
  default: DOMINO_TILE.height,
  small: DOMINO_TILE.height,
  large: 42,
};

/** How high a line of normal text is in Obsidian, in pixels */
const LINE_HEIGHT = 24;

/**
 * Cards from this height on are drawn upright. On smaller ones, the rank
 * wouldn't be as large as the text around the card.
 */
const SMALLEST_UPRIGHT_CARD = 41;

// ---------------------------------------------------------------------------
// The widget
// ---------------------------------------------------------------------------

export class DrawWidget extends InteractiveWidget {
  kind: DrawKind = "cards";

  /** The number of cards in the deck, or the highest half of the domino set */
  set = DECK;

  /** How many are drawn at once: the 3 in `3dC` */
  count = 1;

  /** The latest draw, or empty when everything is face down */
  drawnItems: string[] = [];

  color = "";
  size = CARD_SIZES.default;

  /** One button for each card or tile */
  itemEls: HTMLElement[] = [];

  protected readonly lockedCssClass = "srt-draw-disabled";

  /** True while the animation plays; clicks are ignored meanwhile */
  private isDrawing = false;

  constructor(options: WidgetOptions) {
    super(options);
    this.parseMarkdown(options.markdown);

    // Nobody can draw more cards than there are
    this.count = clamp(this.count, 1, this.fullSet.length);
    this.size = Math.max(this.size, this.sizes.minimum);
  }

  private parseMarkdown(markdown: string) {
    const match = codeContent(markdown).match(DRAW_PARTS_REGEX);

    // The views only create widgets for text that matches DRAW_REGEX
    if (!match) {
      return;
    }

    const [, lockMark, countText, letter, setText, styleText, resultText] =
      match;

    this.lockedInMarkdown = !!lockMark;
    this.kind = letter === "C" ? "cards" : "dominoes";
    this.count = countText ? parseInt(countText) : 1;
    this.set = setText ? parseInt(setText) : DEFAULT_SETS[this.kind];
    this.drawnItems = parseItems(this.kind, resultText ?? "");

    const style = parseStyleParameters(
      splitStyleParameters(styleText ?? ""),
      this.sizes.default,
    );
    this.color = style.color;
    this.size = style.size;
  }

  /** What to draw, without style or result: "3dC54" */
  private get formulaText(): string {
    const count = this.count > 1 ? this.count : "";
    const letter = this.kind === "cards" ? "C" : "D";
    const set = this.set === DEFAULT_SETS[this.kind] ? "" : this.set;

    return `${count}d${letter}${set}`;
  }

  toMarkdown(wrap = ""): string {
    const lockMark = this.lockedInMarkdown ? "!" : "";
    const style = styleParametersToMarkdown(this.color, this.size, this.sizes);
    const result = this.drawnItems.length
      ? `: ${this.drawnItems.join(", ")}`
      : "";

    return `${wrap}${lockMark}${this.formulaText}${style}${result}${wrap}`;
  }

  // -------------------------------------------------------------------------
  // Drawing from the set
  // -------------------------------------------------------------------------

  private get fullSet(): string[] {
    return createFullSet(this.kind, this.set);
  }

  /** What is left in the set, without what is on the table now */
  private get remainingItems(): string[] {
    return remainingItems(this.kind, this.set, this.drawnItems);
  }

  /** Shuffle everything back in and draw again, with a short animation */
  private startDrawing(
    event: ClickOrKeyEvent,
    onChange?: (event: ClickOrKeyEvent) => void,
  ) {
    if (this.isLocked || this.isDrawing) {
      return;
    }

    this.isDrawing = true;
    const { fullSet } = this;

    playRollAnimation((isFinalFrame) => {
      this.drawnItems = drawItems(this.kind, fullSet, this.count);
      this.showItems();

      if (isFinalFrame) {
        this.isDrawing = false;
        onChange?.(event);
      }
    });
  }

  /** Keep what was drawn, and add one that isn't there yet */
  private drawOneMore() {
    this.drawnItems = [
      ...this.drawnItems,
      ...drawItems(this.kind, this.remainingItems, 1),
    ];

    // From now on, a click draws this many
    this.count = this.drawnItems.length;
    this.showItems();
  }

  private turnFaceDown() {
    this.drawnItems = [];
    this.showItems();
  }

  /** Use another set from the next draw on. What was drawn stays. */
  private changeSet(set: number) {
    this.set = set;
    this.count = Math.min(this.count, this.fullSet.length);
    this.showItems();
  }

  // -------------------------------------------------------------------------
  // Showing the cards or tiles
  // -------------------------------------------------------------------------

  private get sizes(): SizeOptions {
    return this.kind === "cards" ? CARD_SIZES : DOMINO_SIZES;
  }

  /** The width and height of the picture, before it is scaled to `size` */
  private get pictureSize(): PictureSize {
    if (this.kind === "dominoes") {
      return DOMINO_TILE;
    }

    return this.size >= SMALLEST_UPRIGHT_CARD ? UPRIGHT_CARD : CARD_IN_LINE;
  }

  /** Show what was drawn, or face-down cards or tiles before that */
  private showItems() {
    const isFaceDown = this.drawnItems.length === 0;
    const itemCount = isFaceDown ? this.count : this.drawnItems.length;

    // Add or remove buttons until there is one for each card or tile
    while (this.itemEls.length < itemCount) {
      this.itemEls.push(this.createItemEl());
    }
    while (this.itemEls.length > itemCount) {
      this.itemEls.pop()?.remove();
    }

    this.itemEls.forEach((itemEl, index) => {
      this.drawPicture(itemEl, this.drawnItems[index]);
    });

    const tooltip = isFaceDown
      ? this.formulaText
      : describeItems(this.kind, this.drawnItems);
    setTooltip(this.el, tooltip, { delay: 0 });
  }

  private createItemEl(): HTMLElement {
    const itemEl = this.el.createEl("button");
    itemEl.classList.add("clickable-icon", "srt-draw-item");

    return itemEl;
  }

  /** Draw one card or tile, or its back when it is face down */
  private drawPicture(itemEl: HTMLElement, item: string | undefined) {
    const { width, height } = this.pictureSize;
    const scale = this.size / height;

    itemEl.empty();
    const svgEl = itemEl.createSvg("svg", {
      cls: "srt-draw-svg",
      attr: {
        viewBox: `0 0 ${width} ${height}`,

        // The stylesheet overrides these, to make the picture grow with the
        // text around it (see .srt-draw-svg)
        width: width * scale,
        height: this.size,
      },
    });
    svgEl.style.setProperty("--srt-draw-width", `${width * scale}`);
    svgEl.style.setProperty("--srt-draw-height", `${this.size}`);

    if (this.kind === "dominoes") {
      drawTile(svgEl, item, this.set === DOUBLE_TWELVE);
      return;
    }

    drawCard(svgEl, item, this.pictureSize);

    // A chosen color is used for all cards, also for hearts and diamonds
    const isRed = !this.color && item !== undefined && isRedCard(item);
    itemEl.classList.toggle("srt-draw-red", isRed);
  }

  generateDOM({ onFocus, onChange, doc }: DomOptions) {
    this.el = createRootElement(doc);
    this.el.classList.add("srt-draw");
    this.el.classList.toggle("srt-draw-tall", this.size > LINE_HEIGHT);
    this.updateLockedClass();

    // The stylesheet draws everything in the color of the text around it, or
    // in the color that was chosen here
    this.el.style.color = this.color ? toCssColor(this.color) : "";

    this.itemEls = [];
    this.showItems();

    // All cards are drawn together, so it doesn't matter which one is clicked
    this.el.onclick = (event) => {
      stopEvent(event);
      this.startDrawing(event, onChange);
    };

    this.el.oncontextmenu = (event) => {
      stopEvent(event);

      // Wait for the draw to finish before offering changes
      if (this.isDrawing) {
        return;
      }

      this.showMenu(event, { onChange, onFocus });
    };
  }

  // -------------------------------------------------------------------------
  // The menu
  // -------------------------------------------------------------------------

  private showMenu(event: MouseEvent, { onChange, onFocus }: DomOptions) {
    const isFaceDown = this.drawnItems.length === 0;
    const isLarge = this.size > LINE_HEIGHT;

    createMenu([
      {
        title: isFaceDown ? "Draw" : "Draw again",
        disabled: this.isLocked,
        onClick: (event) => this.startDrawing(event, onChange),
      },
      {
        title: "Draw one more",
        disabled:
          this.isLocked || isFaceDown || this.remainingItems.length === 0,
        onClick: (event) => {
          this.drawOneMore();
          onChange?.(event);
        },
      },
      {
        title: "Turn face down",
        disabled: this.isLocked || isFaceDown,
        onClick: (event) => {
          this.turnFaceDown();
          onChange?.(event);
        },
      },
      SEPARATOR,
      this.setMenuEntry(onChange),
      { title: "Color", submenu: colorSubmenu(this, onChange) },
      {
        title: "Large",
        checked: isLarge,
        onClick: (event) => {
          this.size = isLarge ? this.sizes.default : this.sizes.large;

          // The cards have to be drawn again at the new size
          this.needsRedraw = true;

          onChange?.(event);
        },
      },
      SEPARATOR,
      this.lockMenuOption(onChange),
      ...editMenuEntries(onFocus),
    ]).showAtMouseEvent(event);
  }

  /** "With jokers" for cards, or the list of sets for dominoes */
  private setMenuEntry(onChange: DomOptions["onChange"]): MenuEntry {
    const chooseSet = (set: number) => (event: ClickOrKeyEvent) => {
      this.changeSet(set);
      onChange?.(event);
    };

    if (this.kind === "cards") {
      const hasJokers = this.set === DECK_WITH_JOKERS;

      return {
        title: "With jokers",
        checked: hasJokers,
        disabled: this.isLocked,
        onClick: chooseSet(hasJokers ? DECK : DECK_WITH_JOKERS),
      };
    }

    return {
      title: "Set",
      submenu: DOMINO_SETS.map(({ title, set }) => ({
        title,
        note: `${createFullSet("dominoes", set).length} tiles`,
        checked: this.set === set,
        disabled: this.isLocked,
        onClick: chooseSet(set),
      })),
    };
  }
}
