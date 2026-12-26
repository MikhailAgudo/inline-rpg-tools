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
 *   `dC+: K♥, 7♠`           keeps adding: every click draws one more card
 *   `2dC+`                  the first click draws two, then one at a time
 *
 * It is written like dice, but works like a real deck: every card is in there
 * once, so cards that are drawn together are always different. Each click
 * shuffles everything back in first, unless there is a `+`.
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
  drawNextPlace,
  drawTile,
  PictureSize,
  UPRIGHT_CARD,
} from "./draw-shapes";
import { InteractiveWidget } from "./interactive-widget";
import { createMenu, editMenuEntries, MenuEntry, SEPARATOR } from "./menu";
import { playRollAnimation } from "./roll-animation";
import {
  codeContent,
  KEEP_ADDING_SYNTAX,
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

const CARDS_NAME_SYNTAX = `dC(?:${DECK}|${DECK_WITH_JOKERS})?${KEEP_ADDING_SYNTAX}`;

const DOMINOES_NAME_SYNTAX = `dD(?:${DOUBLE_SIX}|${DOUBLE_NINE}|${DOUBLE_TWELVE})?${KEEP_ADDING_SYNTAX}`;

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
 * 1 lock mark, 2 count, 3 letter, 4 set, 5 the `+`, 6 style parameters, 7 what
 * was drawn.
 */
const DRAW_PARTS_REGEX = new RegExp(
  `^(!)?(\\d+)?d([CD])(\\d+)?(\\+)?(${STYLE_PARAMETERS_SYNTAX})(?:(?: = |: ?)(.*))?$`,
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

/** A card or tile that is being added, while its animation plays */
type MovingItem = { item: string; hasLanded: boolean };

export class DrawWidget extends InteractiveWidget {
  kind: DrawKind = "cards";

  /** The number of cards in the deck, or the highest half of the domino set */
  set = DECK;

  /**
   * How many are drawn at once: the 3 in `3dC`. With a `+`, only the first
   * click draws this many.
   */
  count = 1;

  /** Every click adds one more, and the others stay: `dC+` */
  keepsAdding = false;

  /** What was drawn, or empty when everything is face down */
  drawnItems: string[] = [];

  color = "";
  size = CARD_SIZES.default;

  /** One button for each card or tile */
  itemEls: HTMLElement[] = [];

  protected readonly lockedCssClass = "srt-draw-disabled";

  /** True while everything is drawn again; clicks are ignored meanwhile */
  private isDrawing = false;

  /** What is being added. They join `drawnItems` when their animation ends. */
  private movingItems: MovingItem[] = [];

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

    const [
      ,
      lockMark,
      countText,
      letter,
      setText,
      plus,
      styleText,
      resultText,
    ] = match;

    this.lockedInMarkdown = !!lockMark;
    this.kind = letter === "C" ? "cards" : "dominoes";
    this.count = countText ? parseInt(countText) : 1;
    this.set = setText ? parseInt(setText) : DEFAULT_SETS[this.kind];
    this.keepsAdding = !!plus;
    this.drawnItems = parseItems(this.kind, resultText ?? "");

    const style = parseStyleParameters(
      splitStyleParameters(styleText ?? ""),
      this.sizes.default,
    );
    this.color = style.color;
    this.size = style.size;
  }

  /** What to draw, without style or result: "3dC54", "2dC+" */
  private get formulaText(): string {
    const count = this.count > 1 ? this.count : "";
    const letter = this.kind === "cards" ? "C" : "D";
    const set = this.set === DEFAULT_SETS[this.kind] ? "" : this.set;
    const plus = this.keepsAdding ? "+" : "";

    return `${count}d${letter}${set}${plus}`;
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

  /** Everything on the table, also what is still moving */
  private get itemsOnTable(): string[] {
    return [...this.drawnItems, ...this.movingItems.map(({ item }) => item)];
  }

  /** What is left in the set, without what is on the table now */
  private get remainingItems(): string[] {
    return remainingItems(this.kind, this.set, this.itemsOnTable);
  }

  /** True while an animation plays */
  get isAnimating(): boolean {
    return this.isDrawing || this.movingItems.length > 0;
  }

  /** Shuffle everything back in and draw again, with a short animation */
  private startDrawing(
    event: ClickOrKeyEvent,
    onChange?: (event: ClickOrKeyEvent) => void,
  ) {
    if (this.isLocked || this.isAnimating) {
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
  private startAdding(
    event: ClickOrKeyEvent,
    onChange?: (event: ClickOrKeyEvent) => void,
  ) {
    if (this.isLocked || this.isDrawing) {
      return;
    }

    // From now on, every click adds one
    this.keepsAdding = true;

    // The first click of `2dC+` draws two
    const isFirstDraw = this.itemsOnTable.length === 0;
    const count = isFirstDraw ? this.count : 1;

    const addedItems = drawItems(this.kind, this.remainingItems, count).map(
      (item): MovingItem => ({ item, hasLanded: false }),
    );
    this.movingItems.push(...addedItems);
    this.showItems();

    playRollAnimation((isFinalFrame) => {
      // Some may have been taken back in the meantime
      const items = addedItems.filter((added) =>
        this.movingItems.includes(added),
      );

      if (items.length === 0) {
        return;
      }

      this.replaceMovingItems(items);

      if (isFinalFrame) {
        this.landItems(items);
      }

      this.showItems();

      if (!this.isAnimating) {
        onChange?.(event);
      }
    });
  }

  /** Swap these for others from the set. The one that is there may come again. */
  private replaceMovingItems(items: MovingItem[]) {
    const otherItems = [
      ...this.drawnItems,
      ...this.movingItems
        .filter((moving) => !items.includes(moving))
        .map(({ item }) => item),
    ];
    const available = remainingItems(this.kind, this.set, otherItems);

    drawItems(this.kind, available, items.length).forEach((item, index) => {
      items[index].item = item;
    });
  }

  /**
   * The animation of these is over. They join the others in the order in which
   * they are on the table, so one may have to wait for the one before it.
   */
  private landItems(items: MovingItem[]) {
    items.forEach((moving) => {
      moving.hasLanded = true;
    });

    while (this.movingItems[0]?.hasLanded) {
      const [landed] = this.movingItems.splice(0, 1);
      this.drawnItems.push(landed.item);
    }
  }

  /** Take back the one that was added last, also while it is still moving */
  private takeBackLast(
    event: ClickOrKeyEvent,
    onChange?: (event: ClickOrKeyEvent) => void,
  ) {
    if (this.isLocked || this.itemsOnTable.length === 0) {
      return;
    }

    if (this.movingItems.length > 0) {
      this.movingItems.pop();
    } else {
      this.drawnItems.pop();
    }

    this.showItems();

    if (!this.isAnimating) {
      onChange?.(event);
    }
  }

  /** Turn "Keep adding" on or off. What was drawn stays. */
  private toggleKeepAdding() {
    this.keepsAdding = !this.keepsAdding;

    // Without it, a click draws as many as there are now
    if (!this.keepsAdding && this.drawnItems.length > 0) {
      this.count = this.drawnItems.length;
    }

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

  /**
   * How many light places there are at the end. With a `+`, they show what the
   * next click adds.
   */
  private get nextPlaceCount(): number {
    if (!this.keepsAdding || this.isLocked) {
      return 0;
    }

    const isFirstDraw = this.itemsOnTable.length === 0;

    return Math.min(isFirstDraw ? this.count : 1, this.remainingItems.length);
  }

  /**
   * Show what was drawn, or face-down cards or tiles before that. With a `+`,
   * there are light places for the next ones instead.
   */
  private showItems() {
    const items = this.itemsOnTable;
    const { nextPlaceCount } = this;

    const isFaceDown = items.length === 0;
    const itemCount =
      isFaceDown && nextPlaceCount === 0
        ? this.count
        : items.length + nextPlaceCount;

    // Add or remove buttons until there is one for each card or tile
    while (this.itemEls.length < itemCount) {
      this.itemEls.push(this.createItemEl());
    }
    while (this.itemEls.length > itemCount) {
      this.itemEls.pop()?.remove();
    }

    this.itemEls.forEach((itemEl, index) => {
      const isNextPlace = nextPlaceCount > 0 && index >= items.length;
      itemEl.classList.toggle("srt-draw-next", isNextPlace);

      if (isNextPlace) {
        const isLast = index === itemCount - 1;
        this.drawNextPicture(itemEl, isLast);
      } else {
        this.drawPicture(itemEl, items[index]);
      }
    });

    this.el.classList.toggle("srt-draw-adding", this.keepsAdding);

    const tooltip = isFaceDown
      ? this.formulaText
      : describeItems(this.kind, items);
    setTooltip(this.el, tooltip, { delay: 0 });
  }

  private createItemEl(): HTMLElement {
    const itemEl = this.el.createEl("button");
    itemEl.classList.add("clickable-icon", "srt-draw-item");

    return itemEl;
  }

  /** Create the empty picture of a card or tile */
  private createPicture(itemEl: HTMLElement): SVGElement {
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

    return svgEl;
  }

  /** Draw a light place where the next card or tile will be */
  private drawNextPicture(itemEl: HTMLElement, hasPlus: boolean) {
    drawNextPlace(this.createPicture(itemEl), this.pictureSize, hasPlus);
    itemEl.classList.remove("srt-draw-red");
  }

  /** Draw one card or tile, or its back when it is face down */
  private drawPicture(itemEl: HTMLElement, item: string | undefined) {
    const svgEl = this.createPicture(itemEl);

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

    // It doesn't matter which card is clicked: either all of them are drawn
    // again, or none of them changes and there is a new one at the end
    this.el.onclick = (event) => {
      stopEvent(event);

      if (!this.keepsAdding) {
        this.startDrawing(event, onChange);
      } else if (event.shiftKey) {
        this.takeBackLast(event, onChange);
      } else {
        this.startAdding(event, onChange);
      }
    };

    this.el.oncontextmenu = (event) => {
      stopEvent(event);

      // Wait for the draw to finish before offering changes
      if (this.isAnimating) {
        return;
      }

      this.showMenu(event, { onChange, onFocus });
    };
  }

  // -------------------------------------------------------------------------
  // The menu
  // -------------------------------------------------------------------------

  private showMenu(event: MouseEvent, { onChange, onFocus }: DomOptions) {
    const isLarge = this.size > LINE_HEIGHT;

    createMenu([
      ...(this.keepsAdding
        ? this.addingEntries(event, onChange)
        : this.drawingEntries(onChange)),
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
      {
        title: "Keep adding",
        checked: this.keepsAdding,
        disabled: this.isLocked,
        onClick: (event) => {
          this.toggleKeepAdding();
          onChange?.(event);
        },
      },
      this.lockMenuOption((event) => {
        // The light places at the end appear or disappear
        this.showItems();
        onChange?.(event);
      }),
      ...editMenuEntries(onFocus),
    ]).showAtMouseEvent(event);
  }

  /** The first menu items when a click draws everything again */
  private drawingEntries(onChange: DomOptions["onChange"]): MenuEntry[] {
    const isFaceDown = this.drawnItems.length === 0;

    return [
      {
        title: isFaceDown ? "Draw" : "Draw again",
        disabled: this.isLocked,
        onClick: (event) => this.startDrawing(event, onChange),
      },
      {
        title: "Draw one more",
        disabled:
          this.isLocked || isFaceDown || this.remainingItems.length === 0,
        onClick: (event) => this.startAdding(event, onChange),
      },
      {
        title: "Turn face down",
        disabled: this.isLocked || isFaceDown,
        onClick: (event) => {
          this.turnFaceDown();
          onChange?.(event);
        },
      },
    ];
  }

  /** The first menu items when a click adds one more */
  private addingEntries(
    event: MouseEvent,
    onChange: DomOptions["onChange"],
  ): MenuEntry[] {
    const isEmpty = this.drawnItems.length === 0;

    // The place of the card that was clicked, or the last one when the click
    // was on the light place at the end
    const clickedIndex = this.itemEls.findIndex((itemEl) =>
      itemEl.contains(event.target as Node | null),
    );
    const isOnItem = clickedIndex >= 0 && clickedIndex < this.drawnItems.length;
    const removedIndex = isOnItem ? clickedIndex : this.drawnItems.length - 1;

    return [
      {
        title: isEmpty ? "Draw" : "Draw one more",
        disabled: this.isLocked || this.remainingItems.length === 0,
        onClick: (event) => this.startAdding(event, onChange),
      },
      {
        title: isOnItem ? "Remove this one" : "Remove the last one",
        disabled: this.isLocked || isEmpty,
        onClick: (event) => {
          this.drawnItems.splice(removedIndex, 1);
          this.showItems();
          onChange?.(event);
        },
      },
      {
        title: "Start over",
        disabled: this.isLocked || isEmpty,
        onClick: (event) => {
          this.turnFaceDown();
          onChange?.(event);
        },
      },
    ];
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
