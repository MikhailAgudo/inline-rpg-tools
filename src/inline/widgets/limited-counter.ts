/**
 * Limited counter: a number with a maximum.
 *
 *   `3/10`   3 out of 10
 *   `!3/10`  locked
 *
 * Click − or + to change the number by 1 (Shift-click: by 10). Right-click
 * − or + to change the maximum instead. The number never goes above the
 * maximum. Right-click the numbers for the menu, which can also turn the
 * counter into a clock or a row of boxes. A locked counter shows only its
 * numbers, without the buttons.
 */

import { createRootElement, stopEvent } from "../../utils";
import { createCounterButton } from "./counter-button";
import { InteractiveWidget } from "./interactive-widget";
import { createMenu, editMenuEntries, MenuEntry, SEPARATOR } from "./menu";
import {
  codeContent,
  matchEveryCodeSpan,
  matchWholeCodeSpan,
  splitLockMark,
} from "./syntax";
import { ClickOrKeyEvent, DomOptions, WidgetOptions } from "./types";

const LIMITED_COUNTER_SYNTAX = "!?[+-]?\\d+\\/[+-]?\\d+";

/** Matches inline code that is a limited counter: "`3/10`" */
export const LIMITED_COUNTER_REGEX = matchWholeCodeSpan(LIMITED_COUNTER_SYNTAX);

/** Finds every limited counter in a line of markdown */
export const LIMITED_COUNTER_SEARCH_REGEX = matchEveryCodeSpan(
  LIMITED_COUNTER_SYNTAX,
);

/** The amounts offered in the Add and Subtract submenus: 1 to 10 */
const MENU_AMOUNTS = Array.from({ length: 10 }, (_, index) => index + 1);

/** How much Shift-click changes the number or the maximum by */
const BIG_STEP = 10;

export class LimitedCounterWidget extends InteractiveWidget {
  value = 0;
  max = 0;

  /**
   * Set by "Make clock" and "Make boxes". It goes in front of the numbers,
   * which turns the element into a clock (`clock: 3/10`) or a progress
   * track (`boxes: 3/10`).
   */
  conversionPrefix = "";

  // Created by `generateDOM`, which always runs before these are used
  minusEl!: HTMLElement;
  valueEl!: HTMLElement;
  plusEl!: HTMLElement;

  protected readonly lockedCssClass = "srt-count-disabled";

  constructor(options: WidgetOptions) {
    super(options);
    this.parseMarkdown(options.markdown);

    // The number can't start out above the maximum either
    this.value = Math.min(this.value, this.max);
  }

  private parseMarkdown(markdown: string) {
    const { lockedInMarkdown, rest } = splitLockMark(
      codeContent(markdown).trim(),
    );
    const [valueText, maxText] = rest.split("/");

    this.lockedInMarkdown = lockedInMarkdown;
    this.value = parseInt(valueText) || 0;
    this.max = parseInt(maxText) || 0;
  }

  toMarkdown(wrap = ""): string {
    const lockMark = this.lockedInMarkdown ? "!" : "";

    return `${wrap}${lockMark}${this.conversionPrefix}${this.value}/${this.max}${wrap}`;
  }

  /** Change the number. Returns false when the counter is locked. */
  private changeValue(amount: number): boolean {
    return this.setValue(this.value + amount);
  }

  /** Set the number. Returns false when the counter is locked. */
  private setValue(newValue: number): boolean {
    if (this.isLocked) {
      return false;
    }

    this.value = newValue;
    this.limitAndShowValue();

    return true;
  }

  /** Change the maximum. Returns false when the counter is locked. */
  private changeMax(amount: number): boolean {
    if (this.isLocked) {
      return false;
    }

    this.max += amount;
    this.limitAndShowValue();

    return true;
  }

  /** Keep the number at or below the maximum, then show both */
  private limitAndShowValue() {
    this.value = Math.min(this.value, this.max);
    this.valueEl.textContent = `${this.value} / ${this.max}`;
  }

  generateDOM({ onFocus, onChange, doc }: DomOptions) {
    this.el = createRootElement(doc);
    this.el.classList.add("srt-count");
    this.updateLockedClass();

    // [−] 3 / 10 [+]
    this.minusEl = createCounterButton(
      this.el,
      "minus",
      `Subtract 1 (Shift-click: ${BIG_STEP})\nRight-click: lower the maximum`,
    );

    this.valueEl = this.el.createEl("span");
    this.valueEl.textContent = `${this.value} / ${this.max}`;

    this.plusEl = createCounterButton(
      this.el,
      "plus",
      `Add 1 (Shift-click: ${BIG_STEP})\nRight-click: raise the maximum`,
    );

    const saveIfChanged = (changed: boolean, event: ClickOrKeyEvent) => {
      if (changed) {
        onChange?.(event);
      }
    };

    // The numbers: click to edit the markdown, right-click for the menu
    this.valueEl.onclick = () => {
      onFocus?.();
    };
    this.valueEl.oncontextmenu = (event) => {
      stopEvent(event);
      this.showMenu(event, { onChange, onFocus });
    };

    // −: click lowers the number, right-click lowers the maximum
    this.minusEl.onclick = (event) => {
      stopEvent(event);
      const step = event.shiftKey ? BIG_STEP : 1;
      saveIfChanged(this.changeValue(-step), event);
    };
    this.minusEl.oncontextmenu = (event) => {
      stopEvent(event);
      const step = event.shiftKey ? BIG_STEP : 1;
      saveIfChanged(this.changeMax(-step), event);
    };

    // +: click raises the number, right-click raises the maximum
    this.plusEl.onclick = (event) => {
      stopEvent(event);
      const step = event.shiftKey ? BIG_STEP : 1;
      saveIfChanged(this.changeValue(step), event);
    };
    this.plusEl.oncontextmenu = (event) => {
      stopEvent(event);
      const step = event.shiftKey ? BIG_STEP : 1;
      saveIfChanged(this.changeMax(step), event);
    };
  }

  private showMenu(event: MouseEvent, { onChange, onFocus }: DomOptions) {
    // A submenu with +1 ... +10 (or -1 ... -10) that calls `change`
    const amountSubmenu = (
      sign: 1 | -1,
      change: (amount: number) => boolean,
    ): MenuEntry[] =>
      MENU_AMOUNTS.map(
        (amount): MenuEntry => ({
          title: sign > 0 ? `+${amount}` : `-${amount}`,
          onClick: (event) => {
            if (change(sign * amount)) {
              onChange?.(event);
            }
          },
        }),
      );

    const changeValue = (amount: number) => this.changeValue(amount);
    const changeMax = (amount: number) => this.changeMax(amount);

    // Turn this counter into another element type: `clock: 3/10`
    const convertTo = (prefix: string, event: ClickOrKeyEvent) => {
      this.conversionPrefix = prefix;
      this.needsRedraw = true;
      onChange?.(event);
    };

    createMenu([
      {
        title: "Add value",
        disabled: this.isLocked,
        submenu: amountSubmenu(1, changeValue),
      },
      {
        title: "Subtract value",
        disabled: this.isLocked,
        submenu: amountSubmenu(-1, changeValue),
      },
      {
        title: "Add max",
        disabled: this.isLocked,
        submenu: amountSubmenu(1, changeMax),
      },
      {
        title: "Subtract max",
        disabled: this.isLocked,
        submenu: amountSubmenu(-1, changeMax),
      },
      SEPARATOR,
      {
        title: "Reset",
        disabled: this.isLocked,
        onClick: (event) => {
          if (this.setValue(this.max)) {
            onChange?.(event);
          }
        },
      },
      {
        title: "Drain",
        disabled: this.isLocked,
        onClick: (event) => {
          if (this.setValue(0)) {
            onChange?.(event);
          }
        },
      },
      SEPARATOR,
      this.lockMenuOption(onChange),
      SEPARATOR,
      {
        title: "Make clock",
        onClick: (event) => convertTo("clock: ", event),
      },
      {
        title: "Make boxes",
        onClick: (event) => convertTo("boxes: ", event),
      },
      ...editMenuEntries(onFocus),
    ]).showAtMouseEvent(event);
  }
}
