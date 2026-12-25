/**
 * Counter: a number with − and + buttons.
 *
 *   `3`     a counter at 3
 *   `-2`    counters can go below zero
 *   `!3`    a locked counter
 *
 * Click − or + to change the number by 1. Shift-click or right-click them to
 * change it by 10. Click the number to edit the markdown, right-click it for
 * the menu. A locked counter shows only its number, without the buttons.
 */

import { createRootElement, stopEvent } from "../../utils";
import { createCounterButton } from "./counter-button";
import { InteractiveWidget } from "./interactive-widget";
import { createMenu, editMenuEntries } from "./menu";
import {
  codeContent,
  matchEveryCodeSpan,
  matchWholeCodeSpan,
  splitLockMark,
} from "./syntax";
import { ClickOrKeyEvent, DomOptions, WidgetOptions } from "./types";

const COUNTER_SYNTAX = "!?[+-]?\\d+";

/** Matches inline code that is a counter: "`3`" */
export const COUNTER_REGEX = matchWholeCodeSpan(COUNTER_SYNTAX);

/** Finds every counter in a line of markdown */
export const COUNTER_SEARCH_REGEX = matchEveryCodeSpan(COUNTER_SYNTAX);

/** How much Shift-click and right-click change the number by */
const BIG_STEP = 10;

export class CounterWidget extends InteractiveWidget {
  value = 0;

  // Created by `generateDOM`, which always runs before these are used
  minusEl!: HTMLElement;
  valueEl!: HTMLElement;
  plusEl!: HTMLElement;

  protected readonly lockedCssClass = "srt-count-disabled";

  constructor(options: WidgetOptions) {
    super(options);
    this.parseMarkdown(options.markdown);
  }

  private parseMarkdown(markdown: string) {
    const { lockedInMarkdown, rest } = splitLockMark(
      codeContent(markdown).trim(),
    );

    this.lockedInMarkdown = lockedInMarkdown;
    this.value = parseInt(rest) || 0;
  }

  toMarkdown(wrap = ""): string {
    const lockMark = this.lockedInMarkdown ? "!" : "";

    return `${wrap}${lockMark}${this.value}${wrap}`;
  }

  /** Change the number by `amount`. Returns false when the counter is locked. */
  private changeValue(amount: number): boolean {
    if (this.isLocked) {
      return false;
    }

    this.value += amount;
    this.valueEl.textContent = this.value.toString();

    return true;
  }

  generateDOM({ onFocus, onChange, doc }: DomOptions) {
    this.el = createRootElement(doc);
    this.el.classList.add("srt-count");
    this.updateLockedClass();

    // [−] 3 [+]
    this.minusEl = createCounterButton(
      this.el,
      "minus",
      `Subtract 1 (Shift-click or right-click: ${BIG_STEP})`,
    );

    this.valueEl = this.el.createEl("span");
    this.valueEl.textContent = this.value.toString();

    this.plusEl = createCounterButton(
      this.el,
      "plus",
      `Add 1 (Shift-click or right-click: ${BIG_STEP})`,
    );

    const changeAndSave = (amount: number, event: ClickOrKeyEvent) => {
      if (this.changeValue(amount)) {
        onChange?.(event);
      }
    };

    // The number: click to edit the markdown, right-click for the menu
    this.valueEl.onclick = () => {
      onFocus?.();
    };
    this.valueEl.oncontextmenu = (event) => {
      stopEvent(event);

      createMenu([
        this.lockMenuOption(onChange),
        ...editMenuEntries(onFocus),
      ]).showAtMouseEvent(event);
    };

    // −: click for -1 (Shift-click for -10), right-click for -10
    this.minusEl.onclick = (event) => {
      stopEvent(event);
      changeAndSave(event.shiftKey ? -BIG_STEP : -1, event);
    };
    this.minusEl.oncontextmenu = (event) => {
      stopEvent(event);
      changeAndSave(-BIG_STEP, event);
    };

    // +: click for +1 (Shift-click for +10), right-click for +10
    this.plusEl.onclick = (event) => {
      stopEvent(event);
      changeAndSave(event.shiftKey ? BIG_STEP : 1, event);
    };
    this.plusEl.oncontextmenu = (event) => {
      stopEvent(event);
      changeAndSave(BIG_STEP, event);
    };
  }
}
