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
 * With a `+` at the end (`d20+`), every click adds a die instead. That is a
 * row of dice: see dice-row.ts, which is made of the dice in this file.
 *
 * The full formula syntax is described in src/utils/dice-formula.ts. Notes
 * from older versions may also have a size prefix: `sd20`, `lgd6`.
 *
 * Rolling plays a short animation: the die shows a few random faces before
 * it settles. Only the last roll counts, and it is a single fair roll.
 */

import { setIcon, setTooltip } from "obsidian";
import {
  COMPARISON_SYNTAX,
  createRootElement,
  DETAILED_RESULT_REGEX,
  diceFormulaRange,
  DiceFormula,
  DiceTerm,
  FAIL,
  formatDiceResult,
  FormulaTerm,
  FORMULA_SYNTAX,
  joinDiceResults,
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
import { playRollAnimation } from "./roll-animation";
import {
  codeContent,
  KEEP_ADDING_SYNTAX,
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
  KEEP_ADDING_SYNTAX +
  STYLE_PARAMETERS_SYNTAX +
  RESULT_SYNTAX;

/** Matches inline code that is a dice roller: "`d20`", "`d20+`" */
export const DICE_REGEX = matchWholeCodeSpan(DICE_SYNTAX);

/** Finds every dice roller in a line of markdown */
export const DICE_SEARCH_REGEX = matchEveryCodeSpan(DICE_SYNTAX);

/**
 * Splits dice markdown (without backticks) into its parts. Capture groups:
 * 1 lock mark, 2 size prefix, 3 formula, 4 the `+` of a row of dice, 5 style
 * parameters, 6 saved result.
 */
const DICE_PARTS_REGEX = new RegExp(
  `^(!)?(sm|lg|s|l)?(${FORMULA_SYNTAX}(?:${COMPARISON_SYNTAX})?)(\\+)?(${STYLE_PARAMETERS_SYNTAX})(?:(?: = |: )(.*))?$`,
);

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

/** Die sizes in pixels */
export const DICE_SIZES: SizeOptions = {
  minimum: 10,
  default: 32,
  small: 26,
  large: 44,
};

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

/**
 * The d3 and d4 (triangles) are drawn this much higher, as a fraction of
 * their size. A triangle is widest at the bottom, so the number, which stays
 * level with the text, gets more room.
 */
const TRIANGLE_LIFT = 0.03;

/** Space between a die's outline and the edge of its SVG, for the stroke */
const OUTLINE_INSET = 3;

/**
 * Empty space on the left and right of a die, in pixels, so that it doesn't
 * touch the text next to it
 */
const SIDE_SPACE = 1;

const toRadians = (degrees: number): number => (degrees * Math.PI) / 180;

/** A corner of a die's outline, in pixels from the die's center */
type Corner = { x: number; y: number };

// ---------------------------------------------------------------------------
// Fitting the number inside the die
// ---------------------------------------------------------------------------

/**
 * About how much room bold text takes up, compared to its font size: the
 * width of one character, and the height of a digit.
 */
const CHARACTER_WIDTH = 0.6;
const DIGIT_HEIGHT = 0.73;

/**
 * Obsidian's default text size, in pixels. Dice are drawn so that their
 * numbers fit at this size. With larger text, the stylesheet makes the dice
 * larger too.
 */
const DEFAULT_TEXT_SIZE = 16;

/** Keep at least this many pixels between the number and the die's edge */
const NUMBER_MARGIN = 0.5;

/**
 * The largest font size, in whole pixels, at which a text of this many
 * characters fits inside a die.
 *
 * Think of the text as a box in the middle of the die. For each side of the
 * die, compare two distances from the center, both measured straight towards
 * that side: how far away the side is, and how far the box reaches at a font
 * size of 1px. Dividing them gives the font size at which the box touches
 * the side. The side that is touched first sets the limit.
 */
const largestFittingFontSize = (
  corners: Corner[],
  strokeWidth: number,
  characterCount: number,
): number => {
  const halfTextWidth = (characterCount * CHARACTER_WIDTH) / 2;
  const halfTextHeight = DIGIT_HEIGHT / 2;

  const limits = corners.map((start, index) => {
    const end = corners[(index + 1) % corners.length];
    const sideLength = Math.hypot(end.x - start.x, end.y - start.y);

    // The direction from the center straight towards this side
    const directionX = Math.abs(end.y - start.y) / sideLength;
    const directionY = Math.abs(end.x - start.x) / sideLength;

    // Half of the outline's stroke lies outside the corners, and adds room
    const distanceToSide =
      Math.abs(start.x * end.y - start.y * end.x) / sideLength +
      strokeWidth / 2 -
      NUMBER_MARGIN;

    const textReach = directionX * halfTextWidth + directionY * halfTextHeight;

    return distanceToSide / textReach;
  });

  // Browsers draw text at whole pixels a little better centered
  return Math.floor(Math.min(...limits));
};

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

  /** Whether it is a row of dice: there is a `+` after the formula */
  keepsAdding: boolean;

  /** Style parameters: ["red", "40", "show"] */
  styleParameters: string[];

  /** The saved result after `: ` or ` = `, if any: "4, 3 (7)" */
  resultText: string | undefined;
};

export const parseDiceMarkdown = (content: string): DiceMarkdown => {
  const match = content.match(DICE_PARTS_REGEX);

  if (match) {
    const [
      ,
      lockMark,
      legacySizePrefix,
      formulaText,
      plus,
      styleText,
      resultText,
    ] = match;

    return {
      lockedInMarkdown: !!lockMark,
      legacySizePrefix: legacySizePrefix ?? "",
      formulaText,
      keepsAdding: !!plus,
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
    keepsAdding: false,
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

/**
 * "2d6+3 = " in front of the dice, for the "Show dice" option. Clicking it
 * edits the markdown.
 */
export const addFormulaLabel = (
  el: HTMLElement,
  formulaText: string,
  onFocus?: () => void,
) => {
  const formulaEl = el.createEl("span");
  formulaEl.classList.add("srt-dice-size");
  formulaEl.textContent = `${formulaText} = `;

  formulaEl.onclick = (event) => {
    stopEvent(event);
    onFocus?.();
  };
};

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
  dieEl!: HTMLElement;
  svgEl!: SVGElement;
  frontSvgEl!: SVGElement;
  valueEl!: HTMLElement;

  protected readonly lockedCssClass = "srt-dice-disabled";

  /** True while the rolling animation plays; clicks are ignored meanwhile */
  isRolling = false;

  /** The die is drawn with room for a number of this many characters */
  private characterRoom = 1;

  /**
   * Set when this die becomes the first one of a row (`d20+`). The view then
   * draws that row in its place.
   */
  private becomesRow = false;

  /** The second die of that row, when there already is one */
  private secondDie: DiceWidget | null = null;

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

  get isAnimating(): boolean {
    return this.isRolling;
  }

  /** The latest result as it is saved: "14", "4, 2, 3 (9)", or "" for none */
  get resultText(): string {
    return this.value !== "" ? formatDiceResult(this.rolls, this.value) : "";
  }

  toMarkdown(wrap = ""): string {
    const lockMark = this.lockedInMarkdown ? "!" : "";
    const plus = this.becomesRow ? "+" : "";
    const style =
      styleParametersToMarkdown(this.color, this.size, DICE_SIZES) +
      (this.showFormula ? ",show" : "");

    const results = [this.resultText, this.secondDie?.resultText ?? ""].filter(
      (text) => text !== "",
    );
    const result = results.length ? `: ${joinDiceResults(results)}` : "";

    return `${wrap}${lockMark}${this.formulaText}${plus}${style}${result}${wrap}`;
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
   * Play the rolling animation. `onFinish` is called when the final roll is on
   * the die.
   */
  playRoll(onFinish: () => void) {
    this.isRolling = true;

    playRollAnimation((isFinalFrame) => {
      this.roll(isFinalFrame);

      if (isFinalFrame) {
        this.isRolling = false;
        onFinish();
      }
    });
  }

  /**
   * Roll and save the result. Each die rolls on its own, and ignores clicks
   * until its final result is saved.
   */
  private startRolling(
    event: ClickOrKeyEvent,
    onChange?: (event: ClickOrKeyEvent) => void,
  ) {
    if (this.isLocked || this.isRolling || this.becomesRow) {
      return;
    }

    this.playRoll(() => onChange?.(event));
  }

  /**
   * Keep this result and roll a second die next to it, which makes it a row of
   * dice: `d20: 14` becomes `d20+: 14, 8`.
   */
  private rollOneMore(event: ClickOrKeyEvent, { onChange, doc }: DomOptions) {
    const secondDie = new DiceWidget({
      markdown:
        this.formulaText +
        styleParametersToMarkdown(this.color, this.size, DICE_SIZES),
    });
    secondDie.createElements(doc);
    this.el.append(secondDie.el);

    // Ignore clicks on this die while the other one rolls
    this.isRolling = true;

    secondDie.playRoll(() => {
      this.isRolling = false;
      this.secondDie = secondDie;
      this.turnIntoRow(event, onChange);
    });
  }

  /** From now on, every click adds a die (see dice-row.ts) */
  private turnIntoRow(
    event: ClickOrKeyEvent,
    onChange?: (event: ClickOrKeyEvent) => void,
  ) {
    this.becomesRow = true;
    this.needsRedraw = true;
    onChange?.(event);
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

    return this.labelFor(this.value);
  }

  /** The text shown on the die for a result that isn't Pass or Fail */
  private labelFor(value: number | string): string {
    if (this.dieType !== "fudge" || typeof value !== "number") {
      return value.toString();
    }

    // Fudge dice show "+" and "-" instead of 1 and -1, and nothing for 0
    if (value === 0) return " ";
    if (value === 1) return "+";
    if (value === -1) return "-";

    return value > 0 ? `+${value}` : value.toString();
  }

  /**
   * The tooltip shows the formula. With more than one die it lists every roll
   * instead, and a check spells out the word behind the symbol.
   */
  get tooltip(): string {
    if (this.rolls.length > 1) {
      return this.resultText;
    }

    const isCheck = this.value === PASS || this.value === FAIL;

    return isCheck ? `${this.formulaText}: ${this.value}` : this.formulaText;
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

    // Exploding dice can roll higher than the die has room for
    if (label.length > this.characterRoom) {
      this.characterRoom = label.length;
      this.drawDie();
    }

    // Classes for the check mark and the cross, so a CSS snippet can color
    // them, for example green and red
    this.valueEl.classList.toggle("srt-dice-pass", this.value === PASS);
    this.valueEl.classList.toggle("srt-dice-fail", this.value === FAIL);

    setTooltip(this.el, this.tooltip, { delay: 0 });
  }

  /**
   * Show a plus instead of a number, or go back to the number. The light die
   * at the end of a row has a plus: it is the one that the next click rolls.
   */
  showPlus(hasPlus: boolean) {
    this.el.classList.toggle("srt-dice-next", hasPlus);

    if (hasPlus) {
      setIcon(this.valueEl, "plus");
      this.valueEl.style.color = this.color ? toCssColor(this.color) : "";
    } else {
      this.valueEl.style.color = "";
      this.showResult();
    }
  }

  /** How thick a die's outline is drawn, which rounds its corners */
  private strokeWidth(drawnSize: number): number {
    return Math.max(3, Math.round(drawnSize * 0.12));
  }

  /** The corners of this die's outline, when it is drawn at this size */
  private corners(drawnSize: number): Corner[] {
    const radius = drawnSize / 2 - OUTLINE_INSET;

    const isNumbered = this.dieType === "num";
    const squashBy = isNumbered ? (SQUASHED_DIAMONDS[this.max] ?? 0) : 0;
    const isTriangle = isNumbered && (this.max === 3 || this.max === 4);
    const lift = isTriangle ? drawnSize * TRIANGLE_LIFT : 0;

    return this.cornerAngles().map((angle, index) => {
      const isSquashedCorner = squashBy > 0 && (index === 1 || index === 3);
      const distance = isSquashedCorner ? radius - squashBy : radius;

      return {
        x: Math.cos(toRadians(angle)) * distance,
        y: Math.sin(toRadians(angle)) * distance - lift,
      };
    });
  }

  /**
   * How wide a die of this size really is. Most shapes are narrower than they
   * are high: a d6, for example, is a square whose corners just fit inside a
   * circle. Without this, there would be gaps next to those dice.
   *
   * Both sides get the same width, so the number stays in the middle.
   */
  private drawnWidth(drawnSize: number): number {
    const farthestCorner = Math.max(
      ...this.corners(drawnSize).map(({ x }) => Math.abs(x)),
    );
    const halfStroke = this.strokeWidth(drawnSize) / 2;

    return 2 * (farthestCorner + halfStroke + SIDE_SPACE);
  }

  /** The corners of this die's outline, as angles in degrees */
  private cornerAngles(): number[] {
    if (this.dieType === "fudge") {
      return FUDGE_DIE_CORNER_ANGLES;
    }

    return DIE_CORNER_ANGLES[this.max] ?? OTHER_DIE_CORNER_ANGLES;
  }

  /**
   * How many characters the longest result of this formula has. The die makes
   * room for it from the start, so its size stays the same between rolls.
   */
  private longestResultLength(): number {
    // Checks show a single symbol
    if (this.formula.comparison) {
      return 1;
    }

    const { lowest, highest } = diceFormulaRange(this.formula);

    return Math.max(
      this.labelFor(lowest).length,
      this.labelFor(highest).length,
    );
  }

  /**
   * Choose how large to draw the die: the size it is set to, or larger until
   * the longest number fits at the default text size. Numbers never get
   * smaller than the text around them, because that makes them hard to read.
   */
  private chooseDrawnSize(): { drawnSize: number; numberSize: number } {
    const largestNumberSize = (drawnSize: number) =>
      largestFittingFontSize(
        this.corners(drawnSize),
        this.strokeWidth(drawnSize),
        this.characterRoom,
      );

    let drawnSize = this.size;

    while (largestNumberSize(drawnSize) < DEFAULT_TEXT_SIZE) {
      drawnSize++;
    }

    return { drawnSize, numberSize: largestNumberSize(drawnSize) };
  }

  /** Draw the die's outline, with room for `characterRoom` characters */
  private drawDie() {
    const { drawnSize, numberSize } = this.chooseDrawnSize();
    const drawnWidth = this.drawnWidth(drawnSize);

    // The stylesheet works out the final size from these, because it knows
    // the size of the text around the die (see .srt-dice-btn-container)
    const { style } = this.dieEl;
    style.setProperty("--srt-dice-drawn-width", drawnWidth.toFixed(2));
    style.setProperty("--srt-dice-number-size", `${numberSize}`);

    const centerX = drawnWidth / 2;
    const centerY = drawnSize / 2;
    const points = this.corners(drawnSize).map(
      ({ x, y }) => `${(centerX + x).toFixed(4)} ${(centerY + y).toFixed(4)}`,
    );

    this.dieEl.classList.toggle("srt-dice-uncolored", !this.color);

    for (const svgEl of [this.svgEl, this.frontSvgEl]) {
      svgEl.empty();
      svgEl.setAttribute(
        "viewBox",
        `0 0 ${drawnWidth.toFixed(2)} ${drawnSize}`,
      );

      // The stylesheet overrides these. They keep the size normal for dice
      // still on screen after the plugin, and its styles, are turned off.
      svgEl.setAttribute("width", drawnWidth.toFixed(2));
      svgEl.setAttribute("height", `${drawnSize}`);

      // The outline has the color of the text (see .srt-dice-svg in the
      // styles), or the color that was chosen for this die
      svgEl.style.color = this.color ? toCssColor(this.color) : "";

      svgEl.createSvg("path", {
        attr: {
          d: `M${points.join("L")}Z`,
          "stroke-linejoin": "round",
          "stroke-width": this.strokeWidth(drawnSize),
        },
      });
    }
  }

  /**
   * Create the die, which doesn't react to clicks yet. A row of dice handles
   * those itself.
   */
  createElements(doc?: Document, onFocus?: () => void) {
    this.el = createRootElement(doc);
    this.el.classList.add("srt-dice", `srt-dice-${this.dieType}`);
    this.updateLockedClass();

    if (this.showFormula) {
      addFormulaLabel(this.el, this.formulaText, onFocus);
    }

    // The die: its outline, with the result button on top
    this.dieEl = this.el.createEl("span");
    this.dieEl.classList.add("srt-dice-btn-container");

    // The die is drawn twice. A large die reaches into the lines above and
    // below, where it has to stay behind the text, so the whole die is drawn
    // at the very back. But there, a background color (of a table cell or a
    // highlight, for example) could hide it. So the part inside its own line
    // is drawn again in front, right behind the number.
    //
    // This also lets the stylesheet give the tips of a die without a color a
    // lighter shade than the rest of it (see .srt-dice-uncolored).
    //
    // The SVGs are only as high as the text, and the die sticks out of them
    // ("slice"). That way, a large die doesn't add scroll bars to callouts
    // and tables.
    const createLayer = (name: string) =>
      this.dieEl.createSvg("svg", {
        cls: ["srt-dice-svg", `srt-dice-svg-${name}`],
        attr: { preserveAspectRatio: "xMidYMid slice" },
      });

    this.svgEl = createLayer("back");
    this.frontSvgEl = createLayer("front");
    this.characterRoom = this.longestResultLength();
    this.drawDie();

    this.valueEl = this.dieEl.createEl("button");
    this.valueEl.classList.add("clickable-icon", "srt-dice-btn");
    this.showResult();
  }

  generateDOM(options: DomOptions) {
    const { onChange, onFocus, doc } = options;
    this.createElements(doc, onFocus);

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

      this.showMenu(event, options);
    };
  }

  private showMenu(event: MouseEvent, options: DomOptions) {
    const { onChange, onFocus } = options;

    createMenu([
      {
        title: "Roll",
        disabled: this.isLocked || this.isRolling,
        onClick: (event) => this.startRolling(event, onChange),
      },
      {
        title: "Roll one more",
        disabled: this.isLocked || this.value === "",
        onClick: (event) => this.rollOneMore(event, options),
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
      {
        title: "Keep adding",
        disabled: this.isLocked,
        onClick: (event) => this.turnIntoRow(event, onChange),
      },
      this.lockMenuOption(onChange),
      ...editMenuEntries(onFocus),
    ]).showAtMouseEvent(event);
  }
}
