/**
 * Writing a changed inline element back into the note.
 *
 * Every interactive widget (dice, counters, tracks, clocks) keeps its state
 * in the note's markdown. When the user clicks one, the widget builds its new
 * markdown and asks `replaceInFile` to swap the old inline code for the new
 * one.
 *
 * Finding "the old inline code" is the tricky part. A note can hold several
 * identical elements, and the note can change between the moment a widget
 * was drawn and the moment it is clicked. The rules below make sure we only
 * ever change the element the user actually clicked, and change nothing when
 * we can't tell which one that is.
 */

import { TFile, Vault } from "obsidian";

/** One place in the note where the search pattern matched. */
type ElementMatch = {
  /** Line number, counted from 0. */
  line: number;

  /** Column where the match starts on that line. */
  column: number;

  /** The matched text, e.g. "`dice: 2d6`". */
  text: string;
};

export type ReplaceInFileOptions = {
  vault: Vault;
  file: TFile;

  /**
   * First and last line (counted from 0) of the section that holds the
   * element. Pass -1 for both when the section isn't known.
   */
  lineStart: number;
  lineEnd: number;

  /** Pattern that matches every element of this type. */
  regex: RegExp;

  /** The markdown that replaces the element. */
  newValue: string;

  /**
   * Which match inside the section is the element: 0 for the first element
   * of this type in the section, 1 for the second, and so on.
   */
  replaceIndex: number;

  /**
   * The element's markdown as the widget last saw it. When given, it is used
   * to double-check that we're about to change the right element.
   */
  expectedText?: string;
};

/**
 * Replace one inline element in a note.
 *
 * With known lines, the element is the `replaceIndex`-th regex match in that
 * line range. When `expectedText` is given, the match must also still read
 * exactly as the widget last saw it. If it doesn't (the rendered elements and
 * the source drifted apart), the match with that exact text that sits closest
 * to the expected position is used instead. If there is none, nothing is
 * changed.
 *
 * Without known lines (`-1`), the whole file is searched and the element is
 * only replaced when `expectedText` occurs exactly once, so an unrelated
 * element is never changed.
 *
 * Resolves to whether the note was changed.
 */
export const replaceInFile = (
  options: ReplaceInFileOptions,
): Promise<boolean> => {
  const linesAreKnown = options.lineStart >= 0 && options.lineEnd >= 0;

  // Without a line range, the only safe way to find the element is by its
  // exact text. Without that either, there is nothing we can safely do.
  if (!linesAreKnown && options.expectedText === undefined) {
    return Promise.resolve(false);
  }

  let noteWasChanged = false;

  // `vault.process` hands us the current file content and saves whatever we
  // return. Doing the search inside it means we always work on the latest
  // version of the note, even if it changed since the widget was drawn.
  const replaceElement = (content: string): string => {
    const lines = content.split("\n");

    const matches = findAllMatches(lines, options, linesAreKnown);
    const target = chooseTarget(matches, options, linesAreKnown);

    if (!target) {
      return content;
    }

    const lineText = lines[target.line];
    const textBefore = lineText.substring(0, target.column);
    const textAfter = lineText.substring(target.column + target.text.length);

    lines[target.line] = textBefore + options.newValue + textAfter;
    noteWasChanged = true;

    return lines.join("\n");
  };

  const reportFailure = (error: unknown): boolean => {
    console.error("Inline RPG Tools: could not update the note", error);
    return false;
  };

  // `vault.process` can throw right away or return a rejected promise.
  // Both end up in `reportFailure`.
  try {
    return Promise.resolve(
      options.vault.process(options.file, replaceElement),
    ).then(() => noteWasChanged, reportFailure);
  } catch (error) {
    return Promise.resolve(reportFailure(error));
  }
};

/**
 * List every match of the element pattern in the lines we're allowed to
 * look at, in reading order.
 */
const findAllMatches = (
  lines: string[],
  options: ReplaceInFileOptions,
  linesAreKnown: boolean,
): ElementMatch[] => {
  // Keep the pattern's own flags (e.g. "i") but make sure it is global, so
  // `exec` walks through every match on a line instead of only the first.
  const flags = options.regex.flags.includes("g")
    ? options.regex.flags
    : `${options.regex.flags}g`;
  const pattern = new RegExp(options.regex.source, flags);

  const lastLineOfNote = lines.length - 1;
  const firstLine = linesAreKnown ? options.lineStart : 0;
  const lastLine = Math.min(
    linesAreKnown ? options.lineEnd : lastLineOfNote,
    lastLineOfNote,
  );

  const matches: ElementMatch[] = [];

  for (let line = firstLine; line <= lastLine; line++) {
    pattern.lastIndex = 0;

    let match = pattern.exec(lines[line]);
    while (match !== null) {
      matches.push({ line, column: match.index, text: match[0] });

      // An empty match doesn't move `lastIndex` forward on its own, which
      // would loop forever. Step past it by hand.
      if (match[0] === "") {
        pattern.lastIndex++;
      }

      match = pattern.exec(lines[line]);
    }
  }

  return matches;
};

/**
 * Pick the match that is the clicked element, or `undefined` when we can't
 * be sure which one it is.
 */
const chooseTarget = (
  matches: ElementMatch[],
  options: ReplaceInFileOptions,
  linesAreKnown: boolean,
): ElementMatch | undefined => {
  const { expectedText, replaceIndex } = options;

  // 1. The normal case: the element is still where we expect it, and (when
  //    we know its text) it still reads the same.
  const matchAtExpectedPosition = linesAreKnown
    ? matches[replaceIndex]
    : undefined;

  const expectedMatchStillFits =
    matchAtExpectedPosition !== undefined &&
    (expectedText === undefined ||
      matchAtExpectedPosition.text === expectedText);

  if (expectedMatchStillFits) {
    return matchAtExpectedPosition;
  }

  // Without the element's text, there is no other way to find it.
  if (expectedText === undefined) {
    return undefined;
  }

  // 2. The note changed around the element. Look for elements with exactly
  //    the text the widget showed.
  const matchesWithSameText = matches
    .map((match, position) => ({ match, position }))
    .filter(({ match }) => match.text === expectedText);

  if (linesAreKnown && matchesWithSameText.length > 0) {
    // Several identical elements: take the one closest to where the
    // clicked element was expected to be.
    const distanceFromExpected = (position: number) =>
      Math.abs(position - replaceIndex);

    matchesWithSameText.sort(
      (left, right) =>
        distanceFromExpected(left.position) -
        distanceFromExpected(right.position),
    );

    return matchesWithSameText[0].match;
  }

  // 3. Whole-file search: only safe when the text is unique in the note.
  if (matchesWithSameText.length === 1) {
    return matchesWithSameText[0].match;
  }

  return undefined;
};
