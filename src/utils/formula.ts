/**
 * Dice formula parsing and evaluation.
 *
 * Supported syntax (whitespace allowed around `+`, `-` and comparison signs):
 *   NdS            roll N dice with S sides (N defaults to 1, at most 999), S may be `F` (Fudge)
 *   NdS/a, NdS/d   advantage / disadvantage (take highest / lowest die)
 *   NdSkhX         keep highest X dice
 *   NdSklX         keep lowest X dice
 *   NdSdhX         drop highest X dice
 *   NdSdlX         drop lowest X dice
 *   NdS!           exploding dice (each die re-rolled on max, up to 100 times)
 *   NdS!X          exploding dice capped to X explosions per die
 *   NdSsaX         dice pool: every die strictly above X is a success (1), else 0
 *   NdSsbX         dice pool: every die strictly below X is a success (1), else 0
 *   A + B - C      compound formulas of dice terms and constant modifiers
 *   ... > X        versus comparison (`>`, `>=`, `<`, `<=`), produces Pass / Fail
 */

export const MAX_EXPLOSIONS = 100;
/** Most dice a single term may roll (`999d6`); larger pools freeze the UI */
export const MAX_DICE_QUANTITY = 999;

export const PASS = "Pass";
export const FAIL = "Fail";

// Regex source fragments (no capture groups so they can be freely composed)
export const DICE_TERM_SOURCE =
  "(?:\\d{1,3})?d(?:[1-9]\\d*|F)(?:!\\d*)?(?:[kd][hl]\\d+)?(?:s[ab]-?\\d+)?(?:\\/[ad])?";
export const CONST_TERM_SOURCE = "\\d+";
const TERM_SOURCE = `(?:${DICE_TERM_SOURCE}|${CONST_TERM_SOURCE})`;
const SIGN_SOURCE = "\\s*[+-]\\s*";
export const FORMULA_SOURCE =
  `(?:-?${CONST_TERM_SOURCE}(?:${SIGN_SOURCE}${CONST_TERM_SOURCE})*${SIGN_SOURCE})?` +
  `${DICE_TERM_SOURCE}(?:${SIGN_SOURCE}${TERM_SOURCE})*`;
export const COMPARE_SOURCE = "\\s*(?:>=|<=|>|<)\\s*[+-]?\\d+";

export type Comparator = ">" | ">=" | "<" | "<=";

export type KeepMode = "kh" | "kl" | "dh" | "dl";
export type SuccessMode = "sa" | "sb";

export type DiceTerm = {
  kind: "dice";
  sign: 1 | -1;
  quantity: number;
  fudge: boolean;
  min: number;
  max: number;
  explode: number | null;
  keep: { mode: KeepMode; count: number } | null;
  success: { mode: SuccessMode; target: number } | null;
  advantage: "a" | "d" | null;
};

export type ConstTerm = {
  kind: "const";
  sign: 1 | -1;
  value: number;
};

export type FormulaTerm = DiceTerm | ConstTerm;

export type DiceFormula = {
  terms: FormulaTerm[];
  comparison: { op: Comparator; target: number } | null;
};

export type FormulaResult = {
  /** Every displayed entry: kept dice (signed), followed by constant modifiers (signed) */
  rolls: number[];
  /** Numeric total of the formula */
  total: number;
  /** Displayed result: the total, or Pass / Fail for a versus comparison */
  value: number | string;
};

const TERM_TOKEN_REGEX = new RegExp(
  `^\\s*([+-])?\\s*(?:(\\d+)?d([1-9]\\d*|F)((?:!\\d*)?(?:[kd][hl]\\d+)?(?:s[ab]-?\\d+)?(?:\\/[ad])?)|(\\d+))`,
);
const COMPARE_TOKEN_REGEX = /^\s*(>=|<=|>|<)\s*([+-]?\d+)\s*$/;

const parseDiceModifiers = (term: DiceTerm, modifiers: string) => {
  const modRegex = /!(\d*)|([kd][hl])(\d+)|(s[ab])(-?\d+)|\/([ad])/g;
  for (
    let match = modRegex.exec(modifiers);
    match !== null;
    match = modRegex.exec(modifiers)
  ) {
    if (match[0].startsWith("!")) {
      const cap = match[1] ? parseInt(match[1]) : MAX_EXPLOSIONS;
      term.explode = Math.min(Math.max(cap, 0), MAX_EXPLOSIONS);
    } else if (match[2]) {
      term.keep = { mode: match[2] as KeepMode, count: parseInt(match[3]) };
    } else if (match[4]) {
      term.success = {
        mode: match[4] as SuccessMode,
        target: parseInt(match[5]),
      };
    } else if (match[6]) {
      term.advantage = match[6] as "a" | "d";
    }
  }
};

/**
 * Parse a dice formula (without backticks, params, or result).
 * Returns null when the text is not a valid formula.
 */
export const parseDiceFormula = (text: string): DiceFormula | null => {
  let rest = text.trim();
  let comparison: DiceFormula["comparison"] = null;

  const compareIndex = rest.search(/[<>]/);
  if (compareIndex !== -1) {
    const compareMatch = rest.substring(compareIndex).match(COMPARE_TOKEN_REGEX);
    if (!compareMatch) return null;
    comparison = {
      op: compareMatch[1] as Comparator,
      target: parseInt(compareMatch[2]),
    };
    rest = rest.substring(0, compareIndex);
  }

  const terms: FormulaTerm[] = [];
  while (rest.trim().length) {
    const match = rest.match(TERM_TOKEN_REGEX);
    if (!match) return null;
    if (terms.length > 0 && !match[1]) return null;

    const sign: 1 | -1 = match[1] === "-" ? -1 : 1;
    if (match[5] !== undefined) {
      terms.push({ kind: "const", sign, value: parseInt(match[5]) });
    } else {
      const fudge = match[3] === "F";
      const quantity = match[2] ? parseInt(match[2]) : 1;
      if (quantity > MAX_DICE_QUANTITY) return null;
      const term: DiceTerm = {
        kind: "dice",
        sign,
        quantity,
        fudge,
        min: fudge ? -1 : 1,
        max: fudge ? 1 : parseInt(match[3]),
        explode: null,
        keep: null,
        success: null,
        advantage: null,
      };
      parseDiceModifiers(term, match[4] || "");
      terms.push(term);
    }
    rest = rest.substring(match[0].length);
  }

  if (!terms.some((term) => term.kind === "dice")) return null;

  return { terms, comparison };
};

const rollDie = (min: number, max: number): number =>
  Math.floor(Math.random() * (max - min + 1)) + min;

/** Indices of dice that remain after a keep / drop modifier */
const keptIndices = (
  values: number[],
  keep: DiceTerm["keep"],
): number[] => {
  const all = values.map((_, index) => index);
  if (!keep) return all;

  const count = Math.max(0, Math.min(keep.count, values.length));
  const ascending = [...all].sort(
    (left, right) => values[left] - values[right] || left - right,
  );
  const descending = [...all].sort(
    (left, right) => values[right] - values[left] || left - right,
  );

  let selected: number[];
  switch (keep.mode) {
    case "kh":
      selected = descending.slice(0, count);
      break;
    case "kl":
      selected = ascending.slice(0, count);
      break;
    case "dh":
      selected = descending.slice(count);
      break;
    case "dl":
      selected = ascending.slice(count);
      break;
  }

  return selected.sort((left, right) => left - right);
};

export const rollDiceTerm = (
  term: DiceTerm,
): { rolls: number[]; total: number } => {
  let values: number[] = [];

  for (let i = 0; i < term.quantity; i++) {
    let value = rollDie(term.min, term.max);
    values.push(value);

    // A die whose only face is its maximum (`d1!`) would always explode
    if (term.explode !== null && !term.fudge && term.max > term.min) {
      let explosions = 0;
      while (value === term.max && explosions < term.explode) {
        value = rollDie(term.min, term.max);
        values.push(value);
        explosions++;
      }
    }
  }

  values = keptIndices(values, term.keep).map((index) => values[index]);

  if (term.success) {
    const { mode, target } = term.success;
    values = values.map((value) =>
      (mode === "sa" ? value > target : value < target) ? 1 : 0,
    );
  }

  let total: number;
  // reduce instead of Math.max(...values): spreading a large pool overflows the stack
  if (term.advantage === "a" && values.length) {
    total = values.reduce((best, value) => (value > best ? value : best));
  } else if (term.advantage === "d" && values.length) {
    total = values.reduce((best, value) => (value < best ? value : best));
  } else {
    total = values.reduce((sum, value) => sum + value, 0);
  }

  return {
    rolls: values.map((value) => (term.sign < 0 ? -value : value)),
    total: term.sign * total,
  };
};

export const compareResult = (
  total: number,
  comparison: NonNullable<DiceFormula["comparison"]>,
): string => {
  const { op, target } = comparison;
  let pass = false;
  switch (op) {
    case ">":
      pass = total > target;
      break;
    case ">=":
      pass = total >= target;
      break;
    case "<":
      pass = total < target;
      break;
    case "<=":
      pass = total <= target;
      break;
  }
  return pass ? PASS : FAIL;
};

export const rollDiceFormula = (formula: DiceFormula): FormulaResult => {
  const diceRolls: number[] = [];
  const modifiers: number[] = [];
  let total = 0;

  for (const term of formula.terms) {
    if (term.kind === "dice") {
      const result = rollDiceTerm(term);
      diceRolls.push(...result.rolls);
      total += result.total;
    } else {
      const value = term.sign * term.value;
      modifiers.push(value);
      total += value;
    }
  }

  const value = formula.comparison
    ? compareResult(total, formula.comparison)
    : total;

  return { rolls: [...diceRolls, ...modifiers], total, value };
};

/** Serialize a roll result the way it is stored in markdown */
export const formatDiceResult = (
  rolls: number[],
  value: number | string,
): string => {
  if (rolls.length > 1) {
    return `${rolls.join(", ")} (${value})`;
  }
  return `${value}`;
};
