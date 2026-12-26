/**
 * Building blocks of the inline element syntax, and helpers to read it.
 *
 * Every element is written as inline code: `3/10`, `clock: 2/6`, `d20`.
 * The `..._SYNTAX` constants are regular expression sources (strings)
 * without capture groups, so the widgets can combine them into their own
 * patterns.
 */

/**
 * A leading `!` locks the element, so clicks can't change it:
 * `!3/10`, `!clock: 2/6`.
 */
export const LOCK_MARK_SYNTAX = "!?";

/**
 * Size prefixes from earlier versions of the plugin: `smclock`, `lgboxes`,
 * `sd20`. They still work, but are written back as a size parameter.
 */
export const LEGACY_SIZE_PREFIX_SYNTAX = "(?:sm|lg|s|l)?";

/**
 * Style parameters after the element's name, each starting with `,` or `|`:
 * a color name or hex code and/or a size in pixels: `,red`, `|#fb464c,30`.
 */
export const STYLE_PARAMETERS_SYNTAX = "(?:[|,]#?[\\w\\d]+)*";

/**
 * A `+` after dice, cards or dominoes makes a row that grows: every click adds
 * one more, and the others stay. `d6+`, `2dC+`.
 */
export const KEEP_ADDING_SYNTAX = "\\+?";

/**
 * The value of a progress track or clock: `: 2/6`, `:2/6`, or `: 6`
 * (which means 0 of 6).
 */
export const PROGRESS_VALUE_SYNTAX = ": ?(?:[+-]?\\d+\\/)?\\d+";

/** A pattern that matches a whole inline code span: "`3/10`" */
export const matchWholeCodeSpan = (syntax: string): RegExp =>
  new RegExp(`^\`${syntax}\`$`);

/**
 * A pattern that finds every matching inline code span in a line of
 * markdown. Used to find an element in the note when saving a change.
 */
export const matchEveryCodeSpan = (syntax: string): RegExp =>
  new RegExp(`\`${syntax}\``, "g");

/** The text between the backticks: "`3/10`" → "3/10" */
export const codeContent = (markdown: string): string =>
  markdown.replace(/^`+|`+$/g, "");

/** Split off the lock mark: "!3/10" → locked, "3/10" */
export const splitLockMark = (
  content: string,
): { lockedInMarkdown: boolean; rest: string } => {
  const lockedInMarkdown = content.startsWith("!");

  return {
    lockedInMarkdown,
    rest: lockedInMarkdown ? content.substring(1) : content,
  };
};

/** Split style parameters: ",red|30" → ["red", "30"] */
export const splitStyleParameters = (text: string): string[] =>
  text.split(/[|,]/).filter((parameter) => parameter.length > 0);

/** The parts of a progress track or clock, e.g. "`!smboxes,red: 2/5`" */
export type ProgressMarkdown = {
  lockedInMarkdown: boolean;

  /** The element's name without a size prefix: "boxes", "c", "clock" */
  name: string;

  /** An old size prefix ("sm", "lg", "s" or "l"), or "" */
  legacySizePrefix: string;

  /** The style parameters, e.g. ["red"] */
  styleParameters: string[];

  /** How many boxes or segments are filled */
  value: number;

  /** How many boxes or segments there are */
  max: number;
};

/** Read the markdown of a progress track or clock */
export const parseProgressMarkdown = (markdown: string): ProgressMarkdown => {
  const { lockedInMarkdown, rest } = splitLockMark(
    codeContent(markdown).trim(),
  );

  // "smboxes,red: 2/5" → head "smboxes,red", valueText " 2/5"
  const colonIndex = rest.indexOf(":");
  const head = colonIndex === -1 ? rest : rest.substring(0, colonIndex);
  const valueText = colonIndex === -1 ? "" : rest.substring(colonIndex + 1);

  // "smboxes,red" → "smboxes" and ["red"]
  const parameterStart = head.search(/[|,]/);
  const nameWithPrefix =
    parameterStart === -1 ? head : head.substring(0, parameterStart);
  const styleParameters =
    parameterStart === -1
      ? []
      : splitStyleParameters(head.substring(parameterStart));

  // "smboxes" → "sm" and "boxes". No element name starts with "s" or "l",
  // so the prefix can't swallow part of the name.
  const prefixMatch = nameWithPrefix.match(/^(sm|lg|s|l)?(.*)$/);
  const legacySizePrefix = prefixMatch?.[1] ?? "";
  const name = prefixMatch?.[2] ?? nameWithPrefix;

  // "2/5" → 2 of 5; "5" → 0 of 5
  const [first, second] = valueText.split("/");
  const hasBothNumbers = second !== undefined;

  return {
    lockedInMarkdown,
    name,
    legacySizePrefix,
    styleParameters,
    value: hasBothNumbers ? parseInt(first.trim()) || 0 : 0,
    max: parseInt((hasBothNumbers ? second : first).trim()) || 0,
  };
};
