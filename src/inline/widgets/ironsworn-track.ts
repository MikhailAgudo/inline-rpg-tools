/**
 * Ironsworn progress track: ten boxes that fill up with four ticks each.
 *
 *   `dangerous: 8/40`        a dangerous track with 8 of 40 ticks marked
 *   `epic: 3`                an epic track with 3 ticks (the same as `epic: 3/40`)
 *   `extreme,red,30: 8/40`   red boxes, 30 pixels wide
 *   `!dangerous: 8/40`       locked
 *
 * The name is the rank of the track: `troublesome`, `dangerous`, `formidable`,
 * `extreme` or `epic`. The rank decides how much one click marks.
 *
 * Ironsworn calls one line in a box a "tick", and a box with all four lines
 * (an asterisk) one "progress". The markdown always counts in ticks.
 *
 *   - Click a box that isn't full to mark progress.
 *   - Click a full box to clear that box and everything after it. On a touch
 *     screen, the first tap only shows what a second tap will clear.
 *   - Shift-click to take one mark back.
 *   - Click the name of the rank to change it.
 *   - Right-click for the menu.
 */

import { setTooltip } from "obsidian";
import { capitalize, clamp, createRootElement, stopEvent } from "../../utils";
import {
  colorSubmenu,
  parseStyleParameters,
  sizeSubmenu,
  styleParametersToMarkdown,
  toCssColor,
} from "./appearance";
import { InteractiveWidget } from "./interactive-widget";
import {
  forgetClick,
  isWhereLastClickWas,
  rememberClick,
  timeSinceLastClick,
} from "./last-click";
import { createMenu, editMenuEntries, MenuEntry, SEPARATOR } from "./menu";
import {
  LOCK_MARK_SYNTAX,
  matchEveryCodeSpan,
  matchWholeCodeSpan,
  parseProgressMarkdown,
  STYLE_PARAMETERS_SYNTAX,
} from "./syntax";
import { BOXES_PER_GROUP, TRACK_SIZES } from "./track";
import { ClickOrKeyEvent, DomOptions, WidgetOptions } from "./types";

const BOX_COUNT = 10;
const TICKS_PER_BOX = 4;
const MAX_TICKS = BOX_COUNT * TICKS_PER_BOX;

/** How many ticks one click marks, for each rank */
const TICKS_PER_MARK = {
  troublesome: 3 * TICKS_PER_BOX,
  dangerous: 2 * TICKS_PER_BOX,
  formidable: 1 * TICKS_PER_BOX,
  extreme: 2,
  epic: 1,
};

export type IronswornRank = keyof typeof TICKS_PER_MARK;

/** The ranks from easy to hard, which is also their order in the menu */
const RANKS = Object.keys(TICKS_PER_MARK) as IronswornRank[];

const IRONSWORN_TRACK_SYNTAX =
  LOCK_MARK_SYNTAX +
  `(?:${RANKS.join("|")})` +
  STYLE_PARAMETERS_SYNTAX +
  `: ?\\d+(?:\\/${MAX_TICKS})?`;

/** Matches inline code that is an Ironsworn track: "`dangerous: 8/40`" */
export const IRONSWORN_TRACK_REGEX = matchWholeCodeSpan(IRONSWORN_TRACK_SYNTAX);

/** Finds every Ironsworn track in a line of markdown */
export const IRONSWORN_TRACK_SEARCH_REGEX = matchEveryCodeSpan(
  IRONSWORN_TRACK_SYNTAX,
);

/**
 * The four lines of an asterisk, in the order they are drawn: \ / | and -
 * The coordinates are for a box of 18 by 18. Other sizes are scaled.
 */
const DRAWING_SIZE = 18;
const TICK_LINES = [
  { x1: 4.4, y1: 4.4, x2: 13.6, y2: 13.6 },
  { x1: 13.6, y1: 4.4, x2: 4.4, y2: 13.6 },
  { x1: 9, y1: 3, x2: 9, y2: 15 },
  { x1: 3, y1: 9, x2: 15, y2: 9 },
];

/**
 * Clicking the same box again within this time (in milliseconds) marks again,
 * also when the first click has filled that box. Otherwise, marking twice in a
 * row would clear what was just marked.
 */
const REPEAT_TIME = 1000;

/** How long the first tap on a full box waits for the second, in milliseconds */
const SECOND_TAP_TIME = 4000;

/** How long the mouse rests on something before its tooltip shows */
const TOOLTIP_DELAY = 500;

/** Space between the rank and the menu that opens below it, in pixels */
const MENU_DISTANCE = 6;

/**
 * Did the last click mark progress? This is not kept in the widget, because
 * Reading view draws a new one after every click.
 */
let lastClickMarkedProgress = false;

export type IronswornTrackOptions = WidgetOptions & {
  /** Leave a gap after the 5th box, so the boxes are easier to count */
  markEveryFifth: boolean;
};

export class IronswornTrackWidget extends InteractiveWidget {
  rank: IronswornRank = "dangerous";

  /** How many ticks are marked, over all boxes together */
  ticks = 0;

  color = "";
  size = TRACK_SIZES.default;
  markEveryFifth: boolean;

  /** One button per box */
  btnEls: HTMLElement[] = [];

  /** The lines in the boxes, four per box */
  tickEls: SVGElement[] = [];

  /** Shows the rank, and changes it. Created by `generateDOM`. */
  rankEl!: HTMLElement;

  protected readonly lockedCssClass = "srt-track-disabled";

  /** Was the box that is being clicked pressed with a finger (or a pen)? */
  private isPressedByTouch = false;

  /** The full box that was tapped once and waits for a second tap */
  private tappedBox: number | null = null;

  /** Stops waiting for that second tap */
  private stopWaitingForTap?: () => void;

  /** Shows the preview again when the mouse stays on a box after a click */
  private previewTimer = 0;

  constructor(options: IronswornTrackOptions) {
    super(options);
    this.markEveryFifth = options.markEveryFifth;
    this.parseMarkdown(options.markdown);

    this.ticks = clamp(this.ticks, 0, MAX_TICKS);
    this.size = Math.max(this.size, TRACK_SIZES.minimum);
  }

  private parseMarkdown(markdown: string) {
    const parts = parseProgressMarkdown(markdown);

    this.lockedInMarkdown = parts.lockedInMarkdown;
    this.rank = parts.name as IronswornRank;

    // `clock: 6` is an empty clock with 6 segments. But this track is always
    // as long, so in `epic: 6` the number says how many ticks are marked.
    const isOnlyOneNumber = !markdown.includes("/");
    this.ticks = isOnlyOneNumber ? parts.max : parts.value;

    const style = parseStyleParameters(
      parts.styleParameters,
      TRACK_SIZES.default,
    );
    this.color = style.color;
    this.size = style.size;
  }

  toMarkdown(wrap = ""): string {
    const lockMark = this.lockedInMarkdown ? "!" : "";
    const style = styleParametersToMarkdown(this.color, this.size, TRACK_SIZES);

    return `${wrap}${lockMark}${this.rank}${style}: ${this.ticks}/${MAX_TICKS}${wrap}`;
  }

  // -------------------------------------------------------------------------
  // Changing the track
  // -------------------------------------------------------------------------

  private get ticksPerMark(): number {
    return TICKS_PER_MARK[this.rank];
  }

  private isBoxFull(index: number): boolean {
    return this.ticks >= (index + 1) * TICKS_PER_BOX;
  }

  /** How many ticks will be marked after a click on this box */
  private ticksAfterClick(index: number, isShiftHeld: boolean): number {
    if (isShiftHeld) {
      return clamp(this.ticks - this.ticksPerMark, 0, MAX_TICKS);
    }

    if (this.isBoxFull(index) && !this.isRepeatedMark(index)) {
      // Clear this box and all boxes after it
      return index * TICKS_PER_BOX;
    }

    return clamp(this.ticks + this.ticksPerMark, 0, MAX_TICKS);
  }

  /** Is a click on this box one of several quick clicks to mark progress? */
  private isRepeatedMark(index: number): boolean {
    return (
      lastClickMarkedProgress &&
      timeSinceLastClick() < REPEAT_TIME &&
      isWhereLastClickWas(this.btnEls[index])
    );
  }

  /** Returns whether the click changed the track */
  private clickBox(index: number, event: MouseEvent): boolean {
    if (this.isLocked) {
      return false;
    }

    const newTicks = this.ticksAfterClick(index, event.shiftKey);
    const clearsBoxes = newTicks < this.ticks && !event.shiftKey;
    const isSecondTap = this.tappedBox === index;

    this.cancelTap();

    // A finger can't point at a box to see what a click will do. So the first
    // tap shows it, and a tap in the wrong place never clears anything.
    if (this.isPressedByTouch && clearsBoxes && !isSecondTap) {
      this.waitForSecondTap(index, newTicks);
      return false;
    }

    rememberClick(event);
    lastClickMarkedProgress = newTicks > this.ticks;

    return this.setTicks(newTicks);
  }

  /** Returns false when nothing changed, or when the track is locked */
  private setTicks(newTicks: number): boolean {
    const ticks = clamp(newTicks, 0, MAX_TICKS);

    if (this.isLocked || ticks === this.ticks) {
      return false;
    }

    this.ticks = ticks;
    this.updateBoxes();
    this.updateTooltips();

    return true;
  }

  /** The marked progress stays the same. Returns false when locked. */
  private setRank(rank: IronswornRank): boolean {
    if (this.isLocked || rank === this.rank) {
      return false;
    }

    this.rank = rank;
    this.updateRank();

    return true;
  }

  // -------------------------------------------------------------------------
  // Showing what a click will do
  // -------------------------------------------------------------------------

  /** Mark the ticks that a click on this box will add or clear */
  private showPreview(index: number, isShiftHeld: boolean) {
    window.clearTimeout(this.previewTimer);

    if (this.isLocked) {
      return;
    }

    const boxEl = this.btnEls[index];
    const quietTimeLeft = REPEAT_TIME - timeSinceLastClick();

    // Right after a click, show the result of that click. If the mouse stays
    // there, show what the next click will do a moment later.
    if (quietTimeLeft > 0 && isWhereLastClickWas(boxEl)) {
      this.previewTimer = window.setTimeout(() => {
        if (boxEl.matches(":hover")) {
          this.showPreview(index, isShiftHeld);
        }
      }, quietTimeLeft);
      return;
    }

    this.updateBoxes(this.ticksAfterClick(index, isShiftHeld));
  }

  private hidePreview() {
    window.clearTimeout(this.previewTimer);
    this.updateBoxes();
  }

  /** After the first tap on a full box: show what the second tap will clear */
  private waitForSecondTap(index: number, ticksAfterSecondTap: number) {
    this.tappedBox = index;
    this.updateBoxes(ticksAfterSecondTap);

    const doc = this.el.ownerDocument;
    const boxEl = this.btnEls[index];

    const cancelWhenElsewhere = (event: PointerEvent) => {
      if (!boxEl.contains(event.target as Node)) {
        this.cancelTap();
      }
    };

    doc.addEventListener("pointerdown", cancelWhenElsewhere, true);
    const timer = window.setTimeout(() => this.cancelTap(), SECOND_TAP_TIME);

    this.stopWaitingForTap = () => {
      doc.removeEventListener("pointerdown", cancelWhenElsewhere, true);
      window.clearTimeout(timer);
    };
  }

  /** Forget the first tap, if there was one */
  private cancelTap() {
    if (this.tappedBox === null) {
      return;
    }

    this.stopWaitingForTap?.();
    this.tappedBox = null;
    this.updateBoxes();
  }

  // -------------------------------------------------------------------------
  // Drawing
  // -------------------------------------------------------------------------

  /**
   * Show the marked ticks. With `previewTicks`, also mark what would change if
   * the track had that many ticks.
   */
  private updateBoxes(previewTicks = this.ticks) {
    this.tickEls.forEach((tickEl, tickIndex) => {
      const isMarked = tickIndex < this.ticks;
      const willBeMarked = tickIndex < previewTicks;

      tickEl.classList.toggle("active", isMarked);
      tickEl.classList.toggle(
        "srt-ironsworn-tick-preview",
        isMarked !== willBeMarked,
      );
    });

    this.btnEls.forEach((boxEl, index) => {
      const isFull = this.isBoxFull(index);
      const staysFull = previewTicks >= (index + 1) * TICKS_PER_BOX;

      boxEl.classList.toggle("active", isFull);
      boxEl.classList.toggle("srt-track-preview", isFull && !staysFull);
    });
  }

  /** Hovering the boxes shows how far the track is: "4 progress, 2 ticks" */
  private updateTooltips() {
    const progress = describeProgress(this.ticks);

    for (const boxEl of this.btnEls) {
      setTooltip(boxEl, progress, { delay: TOOLTIP_DELAY });
    }
  }

  private updateRank() {
    this.rankEl.textContent = capitalize(this.rank);

    const amount = describeAmount(this.ticksPerMark);
    setTooltip(this.rankEl, `Marks ${amount} per click`, {
      delay: TOOLTIP_DELAY,
    });
  }

  generateDOM({ onFocus, onChange, doc }: DomOptions) {
    this.el = createRootElement(doc);

    // It looks like the other tracks, so it shares their styles
    this.el.classList.add("srt-track", "srt-ironsworn");
    this.el.classList.toggle("srt-track-by-five", this.markEveryFifth);
    this.updateLockedClass();

    // The stylesheet draws everything in the color of the text around it, or
    // in the color that was chosen for this track
    this.el.style.color = this.color ? toCssColor(this.color) : "";

    this.drawBoxes(onChange);
    this.drawRank(onChange);
    this.updateBoxes();
    this.updateTooltips();
    this.updateRank();

    this.el.oncontextmenu = (event) => {
      stopEvent(event);
      this.cancelTap();
      this.showMenu(event, { onChange, onFocus });
    };
  }

  private drawBoxes(onChange: DomOptions["onChange"]) {
    this.btnEls = [];
    this.tickEls = [];
    let groupEl = this.el;

    for (let index = 0; index < BOX_COUNT; index++) {
      if (index % BOXES_PER_GROUP === 0) {
        groupEl = this.el.createEl("span");
        groupEl.classList.add("srt-track-group");
      }

      const boxEl = groupEl.createEl("button");
      boxEl.classList.add("clickable-icon", "srt-track-btn");
      boxEl.style.width = `${this.size}px`;
      boxEl.style.height = `${this.size}px`;

      const svgEl = boxEl.createSvg("svg", {
        cls: "srt-ironsworn-svg",
        attr: { viewBox: `0 0 ${DRAWING_SIZE} ${DRAWING_SIZE}` },
      });

      for (const line of TICK_LINES) {
        const tickEl = svgEl.createSvg("line", {
          cls: "srt-ironsworn-tick",
          attr: line,
        });
        this.tickEls.push(tickEl);
      }

      this.btnEls.push(boxEl);
      this.addBoxEvents(boxEl, index, onChange);
    }
  }

  private addBoxEvents(
    boxEl: HTMLElement,
    index: number,
    onChange: DomOptions["onChange"],
  ) {
    // Only a mouse can point at a box without clicking it. Browsers send these
    // events for a finger too, just before the click.
    const isMouse = (event: PointerEvent) => event.pointerType === "mouse";

    const showPreview = (event: PointerEvent) => {
      if (isMouse(event)) {
        this.showPreview(index, event.shiftKey);
      }
    };

    // Also while the mouse moves, because Shift may be pressed or released
    // when the mouse is already on the box
    boxEl.onpointerenter = showPreview;
    boxEl.onpointermove = showPreview;

    boxEl.onpointerleave = (event) => {
      if (isMouse(event)) {
        forgetClick();
        this.hidePreview();
      }
    };

    boxEl.onpointerdown = (event) => {
      this.isPressedByTouch = !isMouse(event);
    };

    boxEl.onclick = (event) => {
      stopEvent(event);

      const hasChanged = this.clickBox(index, event);

      if (!this.isPressedByTouch) {
        this.showPreview(index, event.shiftKey);
      }

      // The next click may come from the keyboard, which doesn't press the box
      this.isPressedByTouch = false;

      if (hasChanged) {
        onChange?.(event);
      }
    };
  }

  /** The name of the rank, after the boxes. Clicking it opens a menu. */
  private drawRank(onChange: DomOptions["onChange"]) {
    this.rankEl = this.el.createEl("button");
    this.rankEl.classList.add("clickable-icon", "srt-ironsworn-rank");

    this.rankEl.onclick = (event) => {
      stopEvent(event);

      if (this.isLocked) {
        return;
      }

      const menu = createMenu([
        ...this.rankMenuEntries(onChange),
        SEPARATOR,
        this.clearMenuEntry(onChange),
      ]);

      const { left, bottom } = this.rankEl.getBoundingClientRect();
      menu.showAtPosition(
        { x: left, y: bottom + MENU_DISTANCE },
        this.rankEl.ownerDocument,
      );
    };
  }

  // -------------------------------------------------------------------------
  // Menus
  // -------------------------------------------------------------------------

  /** Every rank, with how much it marks: "Dangerous  2 progress" */
  private rankMenuEntries(onChange: DomOptions["onChange"]): MenuEntry[] {
    return RANKS.map((rank) => ({
      title: capitalize(rank),
      note: describeAmount(TICKS_PER_MARK[rank]),
      checked: rank === this.rank,
      disabled: this.isLocked,
      onClick: (event) => {
        if (this.setRank(rank)) {
          onChange?.(event);
        }
      },
    }));
  }

  private clearMenuEntry(onChange: DomOptions["onChange"]): MenuEntry {
    return this.ticksMenuEntry("Clear track", -MAX_TICKS, onChange);
  }

  /** A menu item that adds ticks, or removes them with a negative amount */
  private ticksMenuEntry(
    title: string,
    amount: number,
    onChange?: (event: ClickOrKeyEvent) => void,
  ): MenuEntry {
    return {
      title,
      disabled: this.isLocked,
      onClick: (event) => {
        if (this.setTicks(this.ticks + amount)) {
          onChange?.(event);
        }
      },
    };
  }

  private showMenu(event: MouseEvent, { onChange, onFocus }: DomOptions) {
    const mark = this.ticksPerMark;
    const markText = describeAmount(mark);

    // An epic track already marks one tick at a time
    const singleTickEntries: MenuEntry[] =
      mark === 1
        ? []
        : [
            SEPARATOR,
            this.ticksMenuEntry("Add 1 tick", 1, onChange),
            this.ticksMenuEntry("Remove 1 tick", -1, onChange),
          ];

    createMenu([
      this.ticksMenuEntry(`Mark ${markText}`, mark, onChange),
      this.ticksMenuEntry(`Take back ${markText}`, -mark, onChange),
      ...singleTickEntries,
      SEPARATOR,
      this.clearMenuEntry(onChange),
      SEPARATOR,
      { title: "Rank", submenu: this.rankMenuEntries(onChange) },
      { title: "Color", submenu: colorSubmenu(this, onChange) },
      { title: "Size", submenu: sizeSubmenu(this, TRACK_SIZES, onChange) },
      SEPARATOR,
      this.lockMenuOption(onChange),
      ...editMenuEntries(onFocus),
    ]).showAtMouseEvent(event);
  }
}

/** 1 → "1 tick", 3 → "3 ticks" */
const describeTicks = (ticks: number): string =>
  ticks === 1 ? "1 tick" : `${ticks} ticks`;

/** What one click marks: 8 → "2 progress", 2 → "2 ticks" */
const describeAmount = (ticks: number): string =>
  ticks % TICKS_PER_BOX === 0
    ? `${ticks / TICKS_PER_BOX} progress`
    : describeTicks(ticks);

/** How far a track is: 18 → "4 progress, 2 ticks" */
const describeProgress = (ticks: number): string => {
  const fullBoxes = Math.floor(ticks / TICKS_PER_BOX);
  const looseTicks = ticks % TICKS_PER_BOX;
  const progress = `${fullBoxes} progress`;

  return looseTicks === 0
    ? progress
    : `${progress}, ${describeTicks(looseTicks)}`;
};
