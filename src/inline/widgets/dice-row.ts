/**
 * Rows of dice that grow: every click rolls one more die, and the earlier
 * results stay. For when you don't know how many dice it will take.
 *
 *   `d6+`                                  nothing has been rolled yet
 *   `d6+: 4, 2, 6`                         three clicks later
 *   `4d6kh3+: 6, 4, 3 (13); 5, 5, 2 (12)`  every click rolls the whole formula
 *   `d6+,red,total: 4, 2, 6`               red, with the total after the dice
 *   `!d6+: 4, 2, 6`                        locked
 *
 * The dice themselves are ordinary dice (see dice.ts). At the end is a light
 * one with a plus. It hasn't been rolled yet, and shows where the next one
 * will be: a click rolls it, and puts a new one after it.
 */

import { setTooltip } from "obsidian";
import {
  createRootElement,
  FAIL,
  joinDiceResults,
  PASS,
  splitDiceResults,
  stopEvent,
} from "../../utils";
import {
  colorSubmenu,
  parseStyleParameters,
  sizeFromLegacyPrefix,
  sizeSubmenu,
  styleParametersToMarkdown,
} from "./appearance";
import {
  addFormulaLabel,
  DICE_SIZES,
  DiceWidget,
  parseDiceMarkdown,
} from "./dice";
import { InteractiveWidget } from "./interactive-widget";
import { createMenu, editMenuEntries, MenuEntry, SEPARATOR } from "./menu";
import { codeContent } from "./syntax";
import { ClickOrKeyEvent, DomOptions, WidgetOptions } from "./types";

/** Style parameters that are switches, not colors or sizes */
const SHOW_FORMULA = "show";
const SHOW_TOTAL = "total";

/** The widget for dice markdown: a row when there is a `+`, or a single die */
export const createDiceWidget = (
  options: WidgetOptions,
): DiceWidget | DiceRowWidget => {
  const { keepsAdding } = parseDiceMarkdown(codeContent(options.markdown));

  return keepsAdding ? new DiceRowWidget(options) : new DiceWidget(options);
};

export class DiceRowWidget extends InteractiveWidget {
  /** The formula that every click rolls: "4d6kh3" */
  formulaText: string;

  /** The dice with a result, and those that are still rolling */
  dice: DiceWidget[];

  color = "";
  size = DICE_SIZES.default;

  /** Show the formula in front of the dice: "d6 = " */
  showFormula: boolean;

  /** Show what the dice add up to after them: " = 12" */
  showTotal: boolean;

  /** False once "Keep adding" is turned off, which makes it a single die */
  keepsAdding = true;

  /** The die at the end, which the next click rolls */
  nextDie!: DiceWidget;

  protected readonly lockedCssClass = "srt-dice-row-disabled";

  private totalEl: HTMLElement | null = null;

  /** The document the row is shown in, for the dice that are added later */
  private doc: Document | undefined;

  constructor(options: WidgetOptions) {
    super(options);

    const parts = parseDiceMarkdown(codeContent(options.markdown));
    this.lockedInMarkdown = parts.lockedInMarkdown;
    this.formulaText = parts.formulaText;

    const switches = [SHOW_FORMULA, SHOW_TOTAL];
    this.showFormula = parts.styleParameters.includes(SHOW_FORMULA);
    this.showTotal = parts.styleParameters.includes(SHOW_TOTAL);

    const style = parseStyleParameters(
      parts.styleParameters.filter(
        (parameter) => !switches.includes(parameter),
      ),
      sizeFromLegacyPrefix(parts.legacySizePrefix, DICE_SIZES),
    );
    this.color = style.color;
    this.size = Math.max(style.size, DICE_SIZES.minimum);

    this.dice = splitDiceResults(parts.resultText ?? "").map((resultText) =>
      this.createDie(resultText),
    );
  }

  /** A die with this result, or one that hasn't been rolled yet */
  private createDie(resultText = ""): DiceWidget {
    const style = styleParametersToMarkdown(this.color, this.size, DICE_SIZES);
    const result = resultText ? `: ${resultText}` : "";

    return new DiceWidget({
      markdown: `${this.formulaText}${style}${result}`,
      lockedBySettings: this.isLocked,
    });
  }

  /** The dice that lie still. Only these are saved and added up. */
  private get finishedDice(): DiceWidget[] {
    return this.dice.filter((die) => !die.isRolling);
  }

  /** Whether any of the dice is still rolling */
  get isAnimating(): boolean {
    return this.dice.some((die) => die.isRolling);
  }

  /** Whether the dice check a target number, and show ✓ and ✗ */
  private get isCheck(): boolean {
    return this.nextDie.formula.comparison !== null;
  }

  /** What the dice add up to */
  private get total(): number {
    return this.finishedDice.reduce((sum, die) => sum + die.total, 0);
  }

  toMarkdown(wrap = ""): string {
    const lockMark = this.lockedInMarkdown ? "!" : "";
    const plus = this.keepsAdding ? "+" : "";
    const style =
      styleParametersToMarkdown(this.color, this.size, DICE_SIZES) +
      (this.showFormula ? `,${SHOW_FORMULA}` : "") +
      (this.showTotal && this.keepsAdding ? `,${SHOW_TOTAL}` : "");

    const results = this.finishedDice.map((die) => die.resultText);
    const result = results.length ? `: ${joinDiceResults(results)}` : "";

    return `${wrap}${lockMark}${this.formulaText}${plus}${style}${result}${wrap}`;
  }

  // -------------------------------------------------------------------------
  // Adding, rolling and removing dice
  // -------------------------------------------------------------------------

  /** Roll the light die at the end, and put a new one after it */
  private rollOneMore(
    event: ClickOrKeyEvent,
    onChange?: (event: ClickOrKeyEvent) => void,
  ) {
    if (this.isLocked) {
      return;
    }

    const newDie = this.nextDie;
    newDie.showPlus(false);
    this.dice.push(newDie);
    this.addNextDie();

    this.rollDie(newDie, event, onChange);
  }

  /** Roll one of the dice. The others stay as they are. */
  private rollDie(
    die: DiceWidget,
    event: ClickOrKeyEvent,
    onChange?: (event: ClickOrKeyEvent) => void,
  ) {
    die.playRoll(() => {
      // It may have been taken back while it was rolling
      if (this.dice.includes(die)) {
        this.finishChange(event, onChange);
      }
    });
  }

  /** Take these dice out of the row */
  private removeDice(
    dice: DiceWidget[],
    event: ClickOrKeyEvent,
    onChange?: (event: ClickOrKeyEvent) => void,
  ) {
    if (this.isLocked || dice.length === 0) {
      return;
    }

    dice.forEach((die) => die.el.remove());
    this.dice = this.dice.filter((die) => !dice.includes(die));

    this.finishChange(event, onChange);
  }

  /**
   * Show the new total, and save when all dice lie still.
   *
   * After quick clicks, several dice roll at the same time. Reading view draws
   * the row again after each save, so saving earlier would make the dice that
   * are still rolling disappear.
   */
  private finishChange(
    event: ClickOrKeyEvent,
    onChange?: (event: ClickOrKeyEvent) => void,
  ) {
    this.updateSummary();

    if (!this.isAnimating) {
      onChange?.(event);
    }
  }

  // -------------------------------------------------------------------------
  // Drawing
  // -------------------------------------------------------------------------

  generateDOM({ onFocus, onChange, doc }: DomOptions) {
    this.doc = doc;
    this.el = createRootElement(doc);
    this.el.classList.add("srt-dice-row");
    this.updateLockedClass();

    if (this.showFormula) {
      addFormulaLabel(this.el, this.formulaText, onFocus);
    }

    for (const die of this.dice) {
      die.createElements(doc);
      this.el.append(die.el);
    }

    this.addNextDie();

    if (this.showTotal && !this.isCheck) {
      this.totalEl = this.el.createEl("span");
      this.totalEl.classList.add("srt-dice-total");

      // Like the formula in front: clicking it edits the markdown
      this.totalEl.onclick = (event) => {
        stopEvent(event);
        onFocus?.();
      };
    }

    this.updateSummary();

    // It doesn't matter which die is clicked. That way, the mouse can stay
    // where it is, and a click never changes an earlier result.
    this.el.onclick = (event) => {
      stopEvent(event);

      if (event.shiftKey) {
        this.removeDice(this.dice.slice(-1), event, onChange);
      } else {
        this.rollOneMore(event, onChange);
      }
    };

    this.el.oncontextmenu = (event) => {
      stopEvent(event);

      // Wait for the dice to finish before offering changes
      if (this.isAnimating) {
        return;
      }

      this.showMenu(event, { onChange, onFocus });
    };
  }

  /** Put the light die after the last one */
  private addNextDie() {
    this.nextDie = this.createDie();
    this.nextDie.createElements(this.doc);

    // A locked row only shows its results. When there are none, the die stays,
    // but without a plus. Otherwise the row would be invisible.
    if (!this.isLocked) {
      this.nextDie.showPlus(true);
    } else if (this.dice.length > 0) {
      return;
    }

    const lastDie = this.dice[this.dice.length - 1];

    if (lastDie) {
      lastDie.el.after(this.nextDie.el);
    } else {
      this.el.append(this.nextDie.el);
    }
  }

  /** Show the total, and all results in the tooltips of the dice */
  private updateSummary() {
    const dice = this.finishedDice;

    if (this.totalEl) {
      this.totalEl.textContent = dice.length ? ` = ${this.total}` : "";
    }

    for (const die of dice) {
      // A die that stands for several rolls lists those
      const hasOwnTooltip = dice.length === 1 || die.rolls.length > 1;

      setTooltip(die.el, hasOwnTooltip ? die.tooltip : this.summary, {
        delay: 0,
      });
    }
  }

  /** All results: "4, 2, 6 (12 in total)", or "2 Pass, 1 Fail" for checks */
  private get summary(): string {
    const values = this.finishedDice.map((die) => die.value);

    if (this.isCheck) {
      const passes = values.filter((value) => value === PASS).length;

      return `${passes} ${PASS}, ${values.length - passes} ${FAIL}`;
    }

    return `${values.join(", ")} (${this.total} in total)`;
  }

  // -------------------------------------------------------------------------
  // The menu
  // -------------------------------------------------------------------------

  private showMenu(event: MouseEvent, { onChange, onFocus }: DomOptions) {
    const isEmpty = this.dice.length === 0;
    const clickedDie = this.dice.find((die) =>
      die.el.contains(event.target as Node | null),
    );

    /** A change that needs the row to be drawn again */
    const changeLook = (change: () => void) => (event: ClickOrKeyEvent) => {
      change();
      this.needsRedraw = true;
      onChange?.(event);
    };

    const totalEntries: MenuEntry[] = this.isCheck
      ? []
      : [
          {
            title: "Show total",
            checked: this.showTotal,
            onClick: changeLook(() => {
              this.showTotal = !this.showTotal;
            }),
          },
        ];

    createMenu([
      {
        title: isEmpty ? "Roll" : "Roll one more",
        disabled: this.isLocked,
        onClick: (event) => this.rollOneMore(event, onChange),
      },
      ...this.clickedDieEntries(clickedDie, onChange),
      {
        title: "Start over",
        disabled: this.isLocked || isEmpty,
        onClick: (event) => this.removeDice(this.dice, event, onChange),
      },
      SEPARATOR,
      { title: "Color", submenu: colorSubmenu(this, onChange) },
      { title: "Size", submenu: sizeSubmenu(this, DICE_SIZES, onChange) },
      {
        title: "Show dice",
        checked: this.showFormula,
        onClick: changeLook(() => {
          this.showFormula = !this.showFormula;
        }),
      },
      ...totalEntries,
      {
        // A single die has room for one result
        title: "Keep adding",
        checked: true,
        disabled: this.isLocked || this.dice.length > 1,
        onClick: changeLook(() => {
          this.keepsAdding = false;
        }),
      },

      this.lockMenuOption((event) => {
        // The light die appears or disappears
        this.needsRedraw = true;
        onChange?.(event);
      }),
      ...editMenuEntries(onFocus),
    ]).showAtMouseEvent(event);
  }

  /** What can be done with the die under the mouse */
  private clickedDieEntries(
    clickedDie: DiceWidget | undefined,
    onChange: DomOptions["onChange"],
  ): MenuEntry[] {
    if (!clickedDie) {
      return [
        {
          title: "Remove the last one",
          disabled: this.isLocked || this.dice.length === 0,
          onClick: (event) =>
            this.removeDice(this.dice.slice(-1), event, onChange),
        },
      ];
    }

    return [
      {
        title: "Roll this one again",
        disabled: this.isLocked,
        onClick: (event) => this.rollDie(clickedDie, event, onChange),
      },
      {
        title: "Remove this one",
        disabled: this.isLocked,
        onClick: (event) => this.removeDice([clickedDie], event, onChange),
      },
    ];
  }
}
