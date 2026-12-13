/**
 * Tab stop: inline code with only spaces in it lines up the text after it.
 *
 *   `Name:` ` ` Value
 *
 * Each space jumps to the next tab stop, like the Tab key in a word
 * processor: "` `" ends at the next multiple of 30 pixels, "`  `" at the one
 * after that, and so on. So text after tab stops on different lines lines up.
 */

import { createRootElement } from "../../utils";
import { DomOptions } from "./types";

/** Matches inline code with only spaces in it: "` `", "`   `" */
export const TAB_STOP_REGEX = /^` +`$/;

/** Distance between tab stops, in pixels */
const TAB_WIDTH = 30;

/** The width to use when the spacer's position can't be measured */
const FALLBACK_WIDTH = 50;

/** A spacer that isn't laid out yet has no position: retry this often... */
const MEASURE_RETRIES = 20;

/** ...this many milliseconds apart */
const MEASURE_RETRY_DELAY = 2;

/**
 * Run a layout read, then a write with its result. Live Preview passes
 * CodeMirror's `requestMeasure`, which runs every widget's reads before any
 * writes, so the browser doesn't have to lay the page out again and again.
 */
export type MeasureScheduler = (
  read: () => number,
  write: (left: number) => void,
) => void;

export type TabStopOptions = {
  /** The inline code, with its backticks: "`  `" */
  markdown: string;

  /** The width measured the last time this tab stop was shown, or 0 */
  initialWidth: number;

  /** Remember a newly measured width for the next time */
  updateInitialWidth: (width: number) => void;
};

export type TabStopDomOptions = Pick<DomOptions, "onFocus" | "doc"> & {
  /**
   * Measure again once the element is in the page. Reading view needs this,
   * because it builds the element before inserting it.
   */
  measureWhenInserted?: boolean;

  /** How to schedule layout reads (see MeasureScheduler) */
  schedule?: MeasureScheduler;
};

export class TabStopWidget {
  /** How many tab stops to jump: the number of spaces */
  tabStopCount: number;

  /** The current width in pixels, or 0 before the first measurement */
  width = 0;

  updateInitialWidth: (width: number) => void;

  /** The spacer element, created by `generateDOM` */
  el!: HTMLElement;

  private schedule?: MeasureScheduler;

  constructor(options: TabStopOptions) {
    // "`   `" → 3 spaces
    this.tabStopCount = options.markdown.length - 2;
    this.width = options.initialWidth;
    this.updateInitialWidth = options.updateInitialWidth;
  }

  toMarkdown(wrap = ""): string {
    return `${wrap}${" ".repeat(this.tabStopCount)}${wrap}`;
  }

  /**
   * The width that makes the spacer end on its tab stop, when it starts
   * `left` pixels from the left edge of its line.
   */
  private widthStartingAt(left: number): number {
    const distanceToNextTabStop = TAB_WIDTH - (left % TAB_WIDTH);
    const furtherTabStops = this.tabStopCount - 1;

    return distanceToNextTabStop + TAB_WIDTH * furtherTabStops;
  }

  private setWidth(width: number) {
    this.width = width;
    this.updateInitialWidth(width);
    this.applyWidth();
  }

  private applyWidth() {
    this.el.style.width = `${this.width}px`;
    this.el.style.minWidth = "2px";
  }

  /**
   * Size the spacer so it ends on its tab stop. Its position is only known
   * once it is laid out, so try a few times before using a fallback width.
   */
  private measure(triesLeft: number) {
    if (triesLeft < 0) {
      this.setWidth(FALLBACK_WIDTH);
      return;
    }

    const readPosition = () => this.el.offsetLeft;
    const applyPosition = (left: number) => {
      // A position of 0 means it isn't laid out yet: try again
      if (left === 0) {
        this.measure(triesLeft - 1);
      } else {
        this.setWidth(this.widthStartingAt(left));
      }
    };

    const isFirstTry = triesLeft === MEASURE_RETRIES;

    if (this.schedule) {
      this.schedule(readPosition, applyPosition);
    } else if (isFirstTry && this.el.isConnected) {
      // Already in the page: measure right away
      applyPosition(readPosition());
    } else if (isFirstTry) {
      // Not in the page yet, so there is no position to read. Skip the
      // layout read and go straight to the retries.
      this.measure(triesLeft - 1);
    } else {
      setTimeout(() => applyPosition(readPosition()), MEASURE_RETRY_DELAY);
    }
  }

  generateDOM({
    onFocus,
    doc,
    measureWhenInserted,
    schedule,
  }: TabStopDomOptions) {
    this.schedule = schedule;

    this.el = createRootElement(doc);
    this.el.classList.add("srt-space");

    // Start with the remembered width, so the text doesn't jump around
    // while the spacer is measured
    if (this.width) {
      this.applyWidth();
    }

    this.measure(MEASURE_RETRIES);

    // Clicking the spacer edits its markdown (Live Preview only)
    this.el.onclick = () => {
      onFocus?.();
    };

    // Obsidian's onNodeInserted fires once this element is in the page. It
    // listens to this element only, works in popout windows and cleans up
    // after itself. It doesn't exist outside Obsidian (in tests).
    if (measureWhenInserted && typeof this.el.onNodeInserted === "function") {
      this.el.onNodeInserted(() => this.measure(MEASURE_RETRIES), true);
    }
  }
}

/**
 * Remembered tab stop widths, so a re-drawn tab stop starts out at the right
 * width. Holds at most `limit` widths; the oldest are forgotten first, so
 * editing and scrolling can't grow it forever.
 */
export class WidthCache<Key> {
  private widths = new Map<Key, number>();

  constructor(private readonly limit = 500) {}

  get(key: Key): number | undefined {
    return this.widths.get(key);
  }

  set(key: Key, width: number) {
    // Re-inserting moves the key to the end, which marks it as the newest
    this.widths.delete(key);
    this.widths.set(key, width);

    if (this.widths.size > this.limit) {
      // A Map keeps insertion order, so the first key is the oldest
      const oldestKey = this.widths.keys().next().value as Key;
      this.widths.delete(oldestKey);
    }
  }

  get size(): number {
    return this.widths.size;
  }
}
