/**
 * Dice: a die with its latest result inside. Click it to roll.
 *
 *   `d20`                  a d20 that hasn't been rolled yet
 *   `d20: 14`              a d20 that rolled 14
 *   `2d6+3: 4, 2, 3 (9)`   every die and modifier, then the total
 *   `d20 >= 15: Pass`      a check against a target number; the die
 *                          shows ✓ for Pass and ✗ for Fail
 *   `4dF`                  Fudge dice: each rolls -1, 0 or +1
 *   `d20,red,40,show`      red, 40 pixels, with the formula next to it
 *   `!d20: 14`             locked
 *
 * The full formula syntax is described in src/utils/dice-formula.ts. Notes
 * from older versions may also have a size prefix: `sd20`, `lgd6`.
 *
 * Rolling plays a short animation: the die shows a few random faces before
 * it settles. Only the last roll counts, and it is a single fair roll.
 */

import { setTooltip } from "obsidian";
import {
  COMPARISON_SYNTAX,
  createRootElement,
  DiceFormula,
  DiceTerm,
  FAIL,
  formatDiceResult,
  FormulaTerm,
  FORMULA_SYNTAX,
  parseDiceFormula,
  PASS,
  rollDiceFormula,
  stopEvent,
} from "../../utils";
import {
  colorSubmenu,
  parseStyleParameters,
  SizeOptions,
  sizeFromLegacyPrefix,
  sizeSubmenu,
  styleParametersToMarkdown,
  toCssColor,
} from "./appearance";
import { InteractiveWidget } from "./interactive-widget";
import { createMenu, editMenuEntries, SEPARATOR } from "./menu";
import {
  codeContent,
  LEGACY_SIZE_PREFIX_SYNTAX,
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

/** A saved result after the formula: `: 14`, ` = 14` or `: 4, 2, 3 (9)` */
const RESULT_SYNTAX = "(?:(?: = |: )[^`]+)?";

const DICE_SYNTAX =
  LOCK_MARK_SYNTAX +
  LEGACY_SIZE_PREFIX_SYNTAX +
  FORMULA_SYNTAX +
  `(?:${COMPARISON_SYNTAX})?` +
  STYLE_PARAMETERS_SYNTAX +
  RESULT_SYNTAX;

/** Matches inline code that is a dice roller: "`d20`" */
export const DICE_REGEX = matchWholeCodeSpan(DICE_SYNTAX);

/** Finds every dice roller in a line of markdown */
export const DICE_SEARCH_REGEX = matchEveryCodeSpan(DICE_SYNTAX);

/**
 * Splits dice markdown (without backticks) into its parts. Capture groups:
 * 1 lock mark, 2 size prefix, 3 formula, 4 style parameters, 5 saved result.
 */
const DICE_PARTS_REGEX = new RegExp(
  `^(!)?(sm|lg|s|l)?(${FORMULA_SYNTAX}(?:${COMPARISON_SYNTAX})?)(${STYLE_PARAMETERS_SYNTAX})(?:(?: = |: )(.*))?$`,
);

/**
 * A saved result that lists every roll: "4, 2, 3 (9)".
 * Capture groups: 1 the rolls, 2 the shown result.
 */
const DETAILED_RESULT_REGEX = /^((?:-?\d+, )*-?\d+) \((.+)\)$/;

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

/** Die sizes in pixels */
const DICE_SIZES: SizeOptions = {
  minimum: 10,
  default: 32,
  small: 26,
  large: 44,
};

/**
 * The rolling animation: wait this many milliseconds, then show the next
 * random face. The waits get longer, so the die seems to slow down. The
 * face shown after the last wait is the real roll.
 */
const ROLL_ANIMATION_DELAYS = [30, 30, 30, 45, 45, 60, 80];

/**
 * During the animation, a face equal to the one on screen is rolled again
 * (so the die visibly changes), but at most this many times per frame.
 */
const MAX_ROLLS_PER_FRAME = 10;

/**
 * A check against a target number (`d20 >= 15`) shows one of these symbols
 * on the die, because the words Pass and Fail don't fit inside it. The note
 * itself still says "Pass" or "Fail", so it stays readable as plain text.
 */
const PASS_SYMBOL = "✓"; // U+2713 CHECK MARK
const FAIL_SYMBOL = "✗"; // U+2717 BALLOT X

/** Used when the formula can't be read, so the die still rolls like a d20 */
const FALLBACK_FORMULA: DiceFormula = {
  terms: [
    {
      kind: "dice",
      sign: 1,
      quantity: 1,
      fudge: false,
      min: 1,
      max: 20,
      explode: null,
      keep: null,
      success: null,
      advantage: null,
    },
  ],
  comparison: null,
};

// ---------------------------------------------------------------------------
// Die shapes
// ---------------------------------------------------------------------------

/**
 * The corners of each die's outline, as angles in degrees: 0° points right
 * and 90° points down (SVG's y axis points down).
 */
const DIE_CORNER_ANGLES: Record<number, number[]> = {
  // d2: a 16-sided polygon that looks like a coin
  2: [
    -90, -67.5, -45, -22.5, 0, 22.5, 45, 67.5, 90, 112.5, 135, 157.5, 180,
    202.5, 225, 247.5,
  ],

  // d3 and d4: a triangle
  3: [-90, 30, 150],
  4: [-90, 30, 150],

  // d5: a stretched hexagon
  5: [0, 30, 150, 180, 210, 330],

  // d6: a square
  6: [-45, 45, 135, 225],

  // d7: a wide pentagon with a flat top
  7: [-110, -70, 20, 90, 160],

  // d8: a diamond
  8: [0, 90, 180, 270],

  // d10 and d100: a diamond, squashed (see SQUASHED_DIAMONDS)
  10: [0, 90, 180, 270],
  100: [0, 90, 180, 270],

  // d12: a pentagon with a point on top
  12: [-90, -18, 54, 126, 198],

  // d14: a narrow, uneven octagon
  14: [-90, -60, -30, 30, 90, 150, 210, 240],

  // d16: an octagon with a flat top
  16: [-67.5, -22.5, 22.5, 67.5, 112.5, 157.5, 202.5, 247.5],

  // d20: a hexagon
  20: [-90, -30, 30, 90, 150, 210],

  // d24: a square with its corners cut off
  24: [31, 59, 121, 149, 211, 239, 301, 329],

  // d30: a decagon
  30: [-90, -54, -18, 18, 54, 90, 126, 162, 198, 234],
};

/** Any die not listed above: an uneven nonagon */
const OTHER_DIE_CORNER_ANGLES = [-90, -65, -17, 7, 58, 80, 137, 174, 224];

/** Fudge dice: a square */
const FUDGE_DIE_CORNER_ANGLES = [-45, 45, 135, 225];

/**
 * The d10 and d100 use the d8's diamond, but squashed: their bottom and top
 * corners (the 2nd and 4th) sit this many pixels closer to the center.
 */
const SQUASHED_DIAMONDS: Record<number, number> = {
  10: 3,
  100: 2,
};

const toRadians = (degrees: number): number => (degrees * Math.PI) / 180;

// ---------------------------------------------------------------------------
// Reading the markdown
// ---------------------------------------------------------------------------

/** "num" for numbered dice, "fudge" for Fudge dice. Also a CSS class. */
export type DieType = "num" | "fudge";

/** The parts of dice markdown, e.g. "!sd20+3,red: 4, 3 (7)" */
type DiceMarkdown = {
  lockedInMarkdown: boolean;

  /** An old size prefix ("sm", "lg", "s" or "l"), or "" */
  legacySizePrefix: string;

  /** The formula, with its comparison if any: "d20+3", "2d6 >= 7" */
  formulaText: string;

  /** Style parameters: ["red", "40", "show"] */
  styleParameters: string[];

  /** The saved result after `: ` or ` = `, if any: "4, 3 (7)" */
  resultText: string | undefined;
};

const parseDiceMarkdown = (content: string): DiceMarkdown => {
  const match = content.match(DICE_PARTS_REGEX);

  if (match) {
    const [, lockMark, legacySizePrefix, formulaText, styleText, resultText] =
      match;

    return {
      lockedInMarkdown: !!lockMark,
      legacySizePrefix: legacySizePrefix ?? "",
      formulaText,
      styleParameters: splitStyleParameters(styleText ?? ""),
      resultText,
    };
  }

  // The text doesn't quite follow the syntax (only possible when a widget is
  // created directly, since the views only create widgets for text that
  // matches DICE_REGEX). Be lenient: everything before the result is the
  // formula, and everything from the first `,` or `|` on is style.
  const resultMatch = content.match(/^(.*?)(?:(?: = |: )(.*))?$/);
  let formulaText = resultMatch?.[1] ?? content;
  const resultText = resultMatch?.[2];

  const lockedInMarkdown = formulaText.startsWith("!");
  if (lockedInMarkdown) {
    formulaText = formulaText.substring(1);
  }

  let styleParameters: string[] = [];
  const parameterStart = formulaText.search(/[|,]/);
  if (parameterStart !== -1) {
    styleParameters = splitStyleParameters(
      formulaText.substring(parameterStart),
    );
    formulaText = formulaText.substring(0, parameterStart);
  }

  return {
    lockedInMarkdown,
    legacySizePrefix: "",
    formulaText: formulaText.trim() || "d20",
    styleParameters,
    resultText,
  };
};

/** "14" → 14, "-2" → -2, "Pass" → "Pass" */
const parseResultValue = (text: string): number | string => {
  const trimmed = text.trim();

  return /^[+-]?\d+$/.test(trimmed) ? parseInt(trimmed) : trimmed;
};

const isDiceTerm = (term: FormulaTerm): term is DiceTerm =>
  term.kind === "dice";

// ---------------------------------------------------------------------------
// The widget
// ---------------------------------------------------------------------------

export class DiceWidget extends InteractiveWidget {
  /** The formula exactly as written, with any comparison: "2d6+3 >= 10" */
  formulaText = "d20";

  formula: DiceFormula = FALLBACK_FORMULA;

  // The first dice term of the formula decides the die's look:

  dieType: DieType = "num";

  /** How many dice: the 2 in `2d6` */
  quantity = 1;

  /** Lowest face */
  min = 1;

  /** Highest face, which also picks the die's shape */
  max = 20;

  /** Advantage (`/a`) or disadvantage (`/d`) */
  advantage: "a" | "d" | null = null;

  /** All constant modifiers added up: the +3 in `d20+3` */
  modifier = 0;

  // The latest roll:

  /**
   * The latest result: a number, "Pass" or "Fail", or "" before the first
   * roll. The die shows Pass and Fail as ✓ and ✗.
   */
  value: number | string = "";

  /** The numeric total */
  total = 0;

  /** Every die (and modifier) that counted */
  rolls: number[] = [];

  // Style:

  color = "";
  size = DICE_SIZES.default;

  /** Show the formula in front of the die: "2d6+3 = [9]" */
  showFormula = false;

  // Created by `generateDOM`, which always runs before these are used
  svgEl!: SVGElement;
  valueEl!: HTMLElement;

  protected readonly lockedCssClass = "srt-dice-disabled";

  /** True while the rolling animation plays; clicks are ignored meanwhile */
  private isRolling = false;

  constructor(options: WidgetOptions) {
    super(options);
    this.parseMarkdown(options.markdown);

    this.size = Math.max(this.size, DICE_SIZES.minimum);
  }

  private parseMarkdown(markdown: string) {
    const parts = parseDiceMarkdown(codeContent(markdown));

    this.lockedInMarkdown = parts.lockedInMarkdown;
    this.formulaText = parts.formulaText;
    this.formula = parseDiceFormula(this.formulaText) ?? FALLBACK_FORMULA;

    const firstDiceTerm = this.formula.terms.find(isDiceTerm);
    if (firstDiceTerm) {
      this.dieType = firstDiceTerm.fudge ? "fudge" : "num";
      this.quantity = firstDiceTerm.quantity;
      this.min = firstDiceTerm.min;
      this.max = firstDiceTerm.max;
      this.advantage = firstDiceTerm.advantage;
    }

    this.modifier = this.formula.terms.reduce(
      (sum, term) =>
        term.kind === "const" ? sum + term.sign * term.value : sum,
      0,
    );

    // "show" is a switch, not a color. An old size prefix sets the starting
    // size; a size parameter wins.
    this.showFormula = parts.styleParameters.includes("show");
    const style = parseStyleParameters(
      parts.styleParameters.filter((parameter) => parameter !== "show"),
      sizeFromLegacyPrefix(parts.legacySizePrefix, DICE_SIZES),
    );
    this.color = style.color;
    this.size = style.size;

    this.readSavedResult(parts.resultText);
  }

  /** Read a saved result: "14", "Pass" or "4, 2, 3 (9)" */
  private readSavedResult(resultText: string | undefined) {
    const text = resultText ? resultText.trim() : "";
    const detailedResult = text.match(DETAILED_RESULT_REGEX);

    if (detailedResult) {
      const [, rollsText, valueText] = detailedResult;
      this.rolls = rollsText.split(", ").map((roll) => parseInt(roll));
      this.value = parseResultValue(valueText);
    } else if (text) {
      this.value = parseResultValue(text);
    }

    if (typeof this.value === "number") {
      this.total = this.value;
    } else if (this.rolls.length) {
      // "Pass" or "Fail": the total is what the rolls add up to
      this.total = this.rolls.reduce((sum, roll) => sum + roll, 0);
    }
  }

  toMarkdown(wrap = ""): string {
    const lockMark = this.lockedInMarkdown ? "!" : "";
    const style =
      styleParametersToMarkdown(this.color, this.size, DICE_SIZES) +
      (this.showFormula ? ",show" : "");
    const result =
      this.value !== "" ? `: ${formatDiceResult(this.rolls, this.value)}` : "";

    return `${wrap}${lockMark}${this.formulaText}${style}${result}${wrap}`;
  }

  // -------------------------------------------------------------------------
  // Rolling
  // -------------------------------------------------------------------------

  /**
   * Roll the formula and show the result.
   *
   * The animation calls this once per frame. Animation frames (`final` is
   * false) roll again when they land on the face already showing, so the
   * die visibly changes. The final roll is a single fair roll: it may well
   * repeat the previous result.
   */
  private roll(final = true) {
    const previousValue = this.value;
    let result = rollDiceFormula(this.formula);

    if (!final) {
      let rollsThisFrame = 1;

      while (
        rollsThisFrame < MAX_ROLLS_PER_FRAME &&
        typeof previousValue === "number" &&
        result.value === previousValue
      ) {
        result = rollDiceFormula(this.formula);
        rollsThisFrame++;
      }
    }

    this.rolls = result.rolls;
    this.total = result.total;
    this.value = result.value;

    this.showResult();
  }

  /**
   * Play the rolling animation, then save the final roll. Each die rolls on
   * its own, and ignores clicks until its final result is saved.
   */
  private startRolling(
    event: ClickOrKeyEvent,
    onChange?: (event: ClickOrKeyEvent) => void,
  ) {
    if (this.isLocked || this.isRolling) {
      return;
    }

    this.isRolling = true;

    const showFrame = (frame: number) => {
      const isFinalFrame = frame === ROLL_ANIMATION_DELAYS.length - 1;
      this.roll(isFinalFrame);

      if (isFinalFrame) {
        this.isRolling = false;
        onChange?.(event);
        return;
      }

      const nextFrame = frame + 1;
      setTimeout(() => showFrame(nextFrame), ROLL_ANIMATION_DELAYS[nextFrame]);
    };

    setTimeout(() => showFrame(0), ROLL_ANIMATION_DELAYS[0]);
  }

  // -------------------------------------------------------------------------
  // Drawing
  // -------------------------------------------------------------------------

  /** The text shown on the die for the current result */
  private resultLabel(): string {
    // A check against a target number shows a symbol instead of a word
    if (this.value === PASS) {
      return PASS_SYMBOL;
    }

    if (this.value === FAIL) {
      return FAIL_SYMBOL;
    }

    if (this.dieType !== "fudge" || typeof this.value !== "number") {
      return this.value.toString();
    }

    // Fudge dice show "+" and "-" instead of 1 and -1, and nothing for 0
    if (this.value === 0) return " ";
    if (this.value === 1) return "+";
    if (this.value === -1) return "-";

    return this.value > 0 ? `+${this.value}` : this.value.toString();
  }

  /** Show the latest result on the die and in its tooltip */
  private showResult() {
    const label = this.resultLabel();
    this.valueEl.textContent = label;

    // A lone "+" or "-" is drawn larger
    const isSingleFudgeSign =
      this.dieType === "fudge" && (this.value === 1 || this.value === -1);
    this.valueEl.classList.toggle("srt-dice-fudge-single", isSingleFudgeSign);

    // A die without visible text: not rolled yet, or a Fudge die showing 0.
    // The stylesheet uses this class to keep it level with the other dice.
    const isBlank = label.trim() === "";
    this.valueEl.classList.toggle("srt-dice-blank", isBlank);

    // Classes for the check mark and the cross, so a CSS snippet can color
    // them, for example green and red
    const isPass = this.value === PASS;
    const isFail = this.value === FAIL;
    this.valueEl.classList.toggle("srt-dice-pass", isPass);
    this.valueEl.classList.toggle("srt-dice-fail", isFail);

    // The tooltip shows the formula. With more than one die it lists every
    // roll instead, and a check spells out the word behind the symbol.
    let tooltip = this.formulaText;

    if (this.rolls.length > 1) {
      tooltip = formatDiceResult(this.rolls, this.value);
    } else if (isPass || isFail) {
      tooltip = `${this.formulaText}: ${this.value}`;
    }

    setTooltip(this.el, tooltip, { delay: 0 });
  }

  /** The corners of this die's outline, as angles in degrees */
  private cornerAngles(): number[] {
    if (this.dieType === "fudge") {
      return FUDGE_DIE_CORNER_ANGLES;
    }

    return DIE_CORNER_ANGLES[this.max] ?? OTHER_DIE_CORNER_ANGLES;
  }

  /** Draw the die's outline */
  private drawDie() {
    this.svgEl.empty();

    const center = this.size / 2;

    // Leave room inside the SVG for the outline's thick stroke
    const radius = center - 3;

    const squashBy =
      this.dieType === "num" ? (SQUASHED_DIAMONDS[this.max] ?? 0) : 0;

    const corners = this.cornerAngles().map((angle, index) => {
      const isSquashedCorner = squashBy > 0 && (index === 1 || index === 3);
      const distance = isSquashedCorner ? radius - squashBy : radius;

      const x = center + Math.cos(toRadians(angle)) * distance;
      const y = center + Math.sin(toRadians(angle)) * distance;

      return `${x.toFixed(4)} ${y.toFixed(4)}`;
    });

    const outlineEl = this.svgEl.createSvg("path", {
      attr: {
        d: `M${corners.join("L")}Z`,
        "stroke-linejoin": "round",
        "stroke-width": Math.max(3, Math.round(this.size * 0.12)),
        stroke: "currentColor",
        fill: "currentColor",
      },
    });

    if (this.color) {
      const cssColor = toCssColor(this.color);
      outlineEl.style.stroke = cssColor;
      outlineEl.style.fill = cssColor;
    }
  }

  generateDOM({ onFocus, onChange, doc }: DomOptions) {
    this.el = createRootElement(doc);
    this.el.classList.add("srt-dice", `srt-dice-${this.dieType}`);
    this.updateLockedClass();
    setTooltip(this.el, this.formulaText, { delay: 0 });

    // "2d6+3 = " in front of the die, when the formula is shown.
    // Clicking it edits the markdown.
    if (this.showFormula) {
      const formulaEl = this.el.createEl("span");
      formulaEl.classList.add("srt-dice-size");
      formulaEl.textContent = `${this.formulaText} = `;

      formulaEl.onclick = (event) => {
        stopEvent(event);
        onFocus?.();
      };
    }

    // The die: its outline, with the result button on top
    const dieEl = this.el.createEl("span");
    dieEl.classList.add("srt-dice-btn-container");
    dieEl.style.width = `${this.size}px`;

    this.svgEl = dieEl.createSvg("svg", {
      cls: "srt-dice-svg",
      attr: {
        width: this.size,
        height: this.size,
      },
    });
    this.drawDie();

    this.valueEl = dieEl.createEl("button");
    this.valueEl.classList.add("clickable-icon", "srt-dice-btn");
    this.showResult();

    this.valueEl.onclick = (event) => {
      stopEvent(event);
      this.startRolling(event, onChange);
    };

    this.el.oncontextmenu = (event) => {
      stopEvent(event);

      // Wait for the roll to finish before offering changes
      if (this.isRolling) {
        return;
      }

      this.showMenu(event, { onChange, onFocus });
    };
  }

  private showMenu(event: MouseEvent, { onChange, onFocus }: DomOptions) {
    createMenu([
      {
        title: "Roll",
        disabled: this.isLocked || this.isRolling,
        onClick: (event) => this.startRolling(event, onChange),
      },
      SEPARATOR,
      { title: "Color", submenu: colorSubmenu(this, onChange) },
      { title: "Size", submenu: sizeSubmenu(this, DICE_SIZES, onChange) },
      {
        title: "Show dice",
        checked: this.showFormula,
        onClick: (event) => {
          this.showFormula = !this.showFormula;

          // The formula in front of the die appears or disappears
          this.needsRedraw = true;

          onChange?.(event);
        },
      },
      this.lockMenuOption(onChange),
      ...editMenuEntries(onFocus),
    ]).showAtMouseEvent(event);
  }
}
