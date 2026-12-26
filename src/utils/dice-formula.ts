/**
 * Dice formulas: reading them, rolling them and writing the result.
 *
 * Supported syntax (spaces are allowed around `+`, `-` and comparisons):
 *
 *   NdS            Roll N dice with S sides. N defaults to 1 and is at most
 *                  999. S may be `F` for Fudge dice (-1, 0 or +1).
 *   NdS/a, NdS/d   Advantage / disadvantage: take the highest / lowest die.
 *   NdSkhX         Keep the highest X dice.
 *   NdSklX         Keep the lowest X dice.
 *   NdSdhX         Drop the highest X dice.
 *   NdSdlX         Drop the lowest X dice.
 *   NdS!           Exploding dice: roll again on the highest face, up to
 *                  100 extra rolls per die.
 *   NdS!X          Exploding dice with at most X extra rolls per die.
 *   NdSsaX         Dice pool: each die above X is a success (1), else 0.
 *   NdSsbX         Dice pool: each die below X is a success (1), else 0.
 *   A + B - C      Add and subtract dice and constant modifiers.
 *   ... > X        Compare the total (`>`, `>=`, `<`, `<=`): Pass or Fail.
 *
 * Example: `2d20kh1 + 3 >= 15` rolls two d20s, keeps the higher one, adds 3
 * and shows Pass when the total is at least 15.
 */

/** Most extra rolls a single exploding die may make */
export const MAX_EXPLOSIONS = 100;

/** Most dice a single term may roll (`999d6`); larger pools freeze the UI */
export const MAX_DICE_QUANTITY = 999;

/** Results shown for a comparison such as `d20 >= 15` */
export const PASS = "Pass";
export const FAIL = "Fail";

// ---------------------------------------------------------------------------
// Syntax
//
// These are regular expression sources without capture groups, so the dice
// widget can combine them into its own regular expressions.
// ---------------------------------------------------------------------------

/** One dice term with its modifiers, e.g. `4d6kh3` or `d20/a` */
export const DICE_TERM_SYNTAX =
  "(?:\\d{1,3})?d(?:[1-9]\\d*|F)(?:!\\d*)?(?:[kd][hl]\\d+)?(?:s[ab]-?\\d+)?(?:\\/[ad])?";

/** A constant modifier, e.g. the `3` in `d20 + 3` */
export const CONSTANT_TERM_SYNTAX = "\\d+";

const ANY_TERM_SYNTAX = `(?:${DICE_TERM_SYNTAX}|${CONSTANT_TERM_SYNTAX})`;

const PLUS_OR_MINUS_SYNTAX = "\\s*[+-]\\s*";

/**
 * A whole formula. It may start with constants (`2 + d6`), but it must
 * contain at least one dice term.
 */
export const FORMULA_SYNTAX =
  `(?:-?${CONSTANT_TERM_SYNTAX}(?:${PLUS_OR_MINUS_SYNTAX}${CONSTANT_TERM_SYNTAX})*${PLUS_OR_MINUS_SYNTAX})?` +
  `${DICE_TERM_SYNTAX}(?:${PLUS_OR_MINUS_SYNTAX}${ANY_TERM_SYNTAX})*`;

/** A comparison after the formula, e.g. ` >= 15` */
export const COMPARISON_SYNTAX = "\\s*(?:>=|<=|>|<)\\s*[+-]?\\d+";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type Comparator = ">" | ">=" | "<" | "<=";

/** kh = keep highest, kl = keep lowest, dh = drop highest, dl = drop lowest */
export type KeepMode = "kh" | "kl" | "dh" | "dl";

/** sa = successes above the target, sb = successes below the target */
export type SuccessMode = "sa" | "sb";

/** A term that rolls dice, e.g. `-4d6kh3` */
export type DiceTerm = {
  kind: "dice";

  /** 1 when the term is added, -1 when it is subtracted */
  sign: 1 | -1;

  quantity: number;

  /** Fudge dice roll -1, 0 or +1 */
  fudge: boolean;

  /** Lowest face */
  min: number;

  /** Highest face */
  max: number;

  /** Most extra rolls per die, or null when the dice don't explode */
  explode: number | null;

  keep: { mode: KeepMode; count: number } | null;

  success: { mode: SuccessMode; target: number } | null;

  advantage: "a" | "d" | null;
};

/** A constant modifier, e.g. `+ 3` */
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

  /** Displayed result: the total, or Pass / Fail for a comparison */
  value: number | string;
};

// ---------------------------------------------------------------------------
// Parsing
// ---------------------------------------------------------------------------

/**
 * Reads one term from the start of the remaining text. Capture groups:
 * 1 sign, 2 dice quantity, 3 sides, 4 dice modifiers, 5 constant value.
 */
const NEXT_TERM_REGEX = new RegExp(
  `^\\s*([+-])?\\s*(?:(\\d+)?d([1-9]\\d*|F)((?:!\\d*)?(?:[kd][hl]\\d+)?(?:s[ab]-?\\d+)?(?:\\/[ad])?)|(\\d+))`,
);

/** Reads the comparison at the end. Capture groups: 1 comparator, 2 target */
const COMPARISON_REGEX = /^\s*(>=|<=|>|<)\s*([+-]?\d+)\s*$/;

/** Reads the modifiers after `NdS`, e.g. the `!kh3` in `4d6!kh3` */
const parseDiceModifiers = (term: DiceTerm, modifiers: string) => {
  const modifierRegex = /!(\d*)|([kd][hl])(\d+)|(s[ab])(-?\d+)|\/([ad])/g;

  for (
    let match = modifierRegex.exec(modifiers);
    match !== null;
    match = modifierRegex.exec(modifiers)
  ) {
    const [
      whole,
      explodeLimit,
      keepMode,
      keepCount,
      successMode,
      successTarget,
      advantage,
    ] = match;

    if (whole.startsWith("!")) {
      const limit = explodeLimit ? parseInt(explodeLimit) : MAX_EXPLOSIONS;
      term.explode = Math.min(Math.max(limit, 0), MAX_EXPLOSIONS);
    } else if (keepMode) {
      term.keep = { mode: keepMode as KeepMode, count: parseInt(keepCount) };
    } else if (successMode) {
      term.success = {
        mode: successMode as SuccessMode,
        target: parseInt(successTarget),
      };
    } else if (advantage) {
      term.advantage = advantage as "a" | "d";
    }
  }
};

/**
 * Read a dice formula, without backticks, style options or a saved result.
 * Returns null when the text is not a valid formula.
 */
export const parseDiceFormula = (text: string): DiceFormula | null => {
  let rest = text.trim();
  let comparison: DiceFormula["comparison"] = null;

  // The comparison, if any, comes last: split it off first
  const comparisonStart = rest.search(/[<>]/);
  if (comparisonStart !== -1) {
    const comparisonMatch = rest
      .substring(comparisonStart)
      .match(COMPARISON_REGEX);
    if (!comparisonMatch) return null;

    comparison = {
      op: comparisonMatch[1] as Comparator,
      target: parseInt(comparisonMatch[2]),
    };
    rest = rest.substring(0, comparisonStart);
  }

  // Then read the terms one by one from the left
  const terms: FormulaTerm[] = [];

  while (rest.trim().length) {
    const match = rest.match(NEXT_TERM_REGEX);
    if (!match) return null;

    const [whole, signText, quantityText, sidesText, modifiers, constantText] =
      match;

    // Every term after the first needs a + or - in front of it
    if (terms.length > 0 && !signText) return null;

    const sign: 1 | -1 = signText === "-" ? -1 : 1;

    if (constantText !== undefined) {
      terms.push({ kind: "const", sign, value: parseInt(constantText) });
    } else {
      const fudge = sidesText === "F";
      const quantity = quantityText ? parseInt(quantityText) : 1;
      if (quantity > MAX_DICE_QUANTITY) return null;

      const term: DiceTerm = {
        kind: "dice",
        sign,
        quantity,
        fudge,
        min: fudge ? -1 : 1,
        max: fudge ? 1 : parseInt(sidesText),
        explode: null,
        keep: null,
        success: null,
        advantage: null,
      };
      parseDiceModifiers(term, modifiers || "");
      terms.push(term);
    }

    rest = rest.substring(whole.length);
  }

  // A formula of constants only is not a dice roll
  if (!terms.some((term) => term.kind === "dice")) return null;

  return { terms, comparison };
};

// ---------------------------------------------------------------------------
// Rolling
// ---------------------------------------------------------------------------

/** A random whole number from `min` to `max`, both included */
const rollDie = (min: number, max: number): number =>
  Math.floor(Math.random() * (max - min + 1)) + min;

/** Positions of the dice that remain after a keep or drop modifier */
const keptIndices = (values: number[], keep: DiceTerm["keep"]): number[] => {
  const all = values.map((_, index) => index);
  if (!keep) return all;

  const count = Math.max(0, Math.min(keep.count, values.length));

  // Ties keep their original order, so the result is predictable
  const lowestFirst = [...all].sort(
    (left, right) => values[left] - values[right] || left - right,
  );
  const highestFirst = [...all].sort(
    (left, right) => values[right] - values[left] || left - right,
  );

  let selected: number[];
  switch (keep.mode) {
    case "kh":
      selected = highestFirst.slice(0, count);
      break;
    case "kl":
      selected = lowestFirst.slice(0, count);
      break;
    case "dh":
      selected = highestFirst.slice(count);
      break;
    case "dl":
      selected = lowestFirst.slice(count);
      break;
  }

  // Report the kept dice in the order they were rolled
  return selected.sort((left, right) => left - right);
};

/** Roll one dice term and apply its modifiers */
export const rollDiceTerm = (
  term: DiceTerm,
): { rolls: number[]; total: number } => {
  let values: number[] = [];

  // A die whose only face is its maximum (`d1!`) would always explode
  const canExplode =
    term.explode !== null && !term.fudge && term.max > term.min;
  const explosionLimit = term.explode ?? 0;

  for (let i = 0; i < term.quantity; i++) {
    let value = rollDie(term.min, term.max);
    values.push(value);

    if (canExplode) {
      let explosions = 0;
      while (value === term.max && explosions < explosionLimit) {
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

  // reduce instead of Math.max(...values): spreading a large pool overflows the stack
  let total: number;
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

/** The lowest and highest total that one dice term can roll */
const diceTermRange = (term: DiceTerm): [number, number] => {
  // How many dice count towards the total
  let diceCount = term.quantity;

  if (term.keep) {
    const { mode, count } = term.keep;
    const isDrop = mode === "dh" || mode === "dl";
    const kept = isDrop ? term.quantity - count : count;

    diceCount = Math.max(0, Math.min(kept, term.quantity));
  }

  if (term.advantage) {
    diceCount = Math.min(diceCount, 1);
  }

  // In a dice pool, each die counts as 0 or 1
  const lowestFace = term.success ? 0 : term.min;
  const highestFace = term.success ? 1 : term.max;

  // Exploding dice can go on for long, but rarely do: allow for one extra
  // roll per die
  const rollsPerDie = term.explode ? 2 : 1;

  const lowest = diceCount * lowestFace;
  const highest = diceCount * highestFace * rollsPerDie;

  return term.sign > 0 ? [lowest, highest] : [-highest, -lowest];
};

/**
 * The lowest and highest total a formula can roll. For exploding dice, the
 * highest total is an estimate: a very lucky roll can go over it.
 */
export const diceFormulaRange = (
  formula: DiceFormula,
): { lowest: number; highest: number } => {
  let lowest = 0;
  let highest = 0;

  for (const term of formula.terms) {
    const [termLowest, termHighest] =
      term.kind === "dice"
        ? diceTermRange(term)
        : [term.sign * term.value, term.sign * term.value];

    lowest += termLowest;
    highest += termHighest;
  }

  return { lowest, highest };
};

/** Pass or Fail for a comparison such as `>= 15` */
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

/** Roll a whole formula */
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

// ---------------------------------------------------------------------------
// Writing results
// ---------------------------------------------------------------------------

/**
 * The result as it is saved in the markdown: just the value for one die
 * (`14`), or every roll followed by the value (`3, 5, 2 (10)`).
 */
export const formatDiceResult = (
  rolls: number[],
  value: number | string,
): string => {
  if (rolls.length > 1) {
    return `${rolls.join(", ")} (${value})`;
  }
  return `${value}`;
};

/**
 * A saved result that lists every roll: "4, 2, 3 (9)".
 * Capture groups: 1 the rolls, 2 the shown result.
 */
export const DETAILED_RESULT_REGEX = /^((?:-?\d+, )*-?\d+) \((.+)\)$/;

/**
 * The results of a row of dice (`d6+`), as they are saved in the markdown:
 *
 *   4, 2, 6                      one number for each die
 *   6, 4, 3 (13); 5, 5, 2 (12)   results that list their rolls have commas
 *                                in them, so a `;` separates these
 */
export const joinDiceResults = (results: string[]): string => {
  const hasDetails = results.some((result) =>
    DETAILED_RESULT_REGEX.test(result),
  );

  return results.join(hasDetails ? "; " : ", ");
};

/** The opposite of `joinDiceResults`: "4, 2, 6" → ["4", "2", "6"] */
export const splitDiceResults = (text: string): string[] => {
  const isSingleDetailedResult = DETAILED_RESULT_REGEX.test(text.trim());
  const separator = text.includes(";") || isSingleDetailedResult ? ";" : ",";

  return text
    .split(separator)
    .map((result) => result.trim())
    .filter((result) => result.length > 0);
};
