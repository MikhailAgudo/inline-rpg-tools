/**
 * Reading and changing inline code in the editor (Live Preview).
 */

import { Text } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { codeContent } from "../widgets/syntax";

/**
 * Document positions of an element's inline code. Widgets hold plain
 * positions like this, never syntax nodes, which would keep old syntax
 * trees in memory.
 */
export type SourceRange = { from: number; to: number };

/** Whether a syntax node is (part of) inline code, but not its backticks */
export const isInlineCodeNode = (name: string): boolean => {
  if (name.includes("formatting")) {
    return false;
  }

  return (
    name === "inline-code" ||
    name === "InlineCode" ||
    name.includes("inline-code") ||
    name.includes("InlineCode")
  );
};

const isWrappedInBackticks = (text: string): boolean =>
  text.length >= 2 && text.startsWith("`") && text.endsWith("`");

/**
 * The inline code span around a syntax node, backticks included.
 *
 * The syntax node may or may not include the backticks, so look one
 * character to each side for them.
 */
export const getInlineCodeSpan = (
  doc: Text,
  from: number,
  to: number,
): { from: number; to: number; text: string } => {
  const nodeText = doc.sliceString(from, to);
  if (isWrappedInBackticks(nodeText)) {
    return { from, to, text: nodeText };
  }

  const widerFrom = Math.max(0, from - 1);
  const widerTo = Math.min(doc.length, to + 1);

  const bothSides = doc.sliceString(widerFrom, widerTo);
  if (isWrappedInBackticks(bothSides)) {
    return { from: widerFrom, to: widerTo, text: bothSides };
  }

  const leftSide = doc.sliceString(widerFrom, to);
  if (isWrappedInBackticks(leftSide)) {
    return { from: widerFrom, to, text: leftSide };
  }

  const rightSide = doc.sliceString(from, widerTo);
  if (isWrappedInBackticks(rightSide)) {
    return { from, to: widerTo, text: rightSide };
  }

  return { from, to, text: nodeText };
};

/** The document position of a widget's DOM element, or null */
const positionOfElement = (
  view: EditorView,
  element?: HTMLElement,
): number | null => {
  if (!element || typeof view.posAtDOM !== "function") {
    return null;
  }

  try {
    const position = view.posAtDOM(element);
    return typeof position === "number" ? position : null;
  } catch (_error) {
    // The element is no longer in the editor
    return null;
  }
};

type ReplaceOptions = {
  /** The element's markdown as the widget last saw it: "`3/10`" */
  expectedMarkdown?: string;

  /** The widget's element, to find the element's place in the document */
  dom?: HTMLElement;
};

/**
 * Find where a widget's inline code is now.
 *
 * The positions a widget holds can be out of date (e.g. after edits
 * elsewhere in the note), so check that they still hold the widget's
 * markdown. If they don't, look for that markdown near the widget, so an
 * out-of-date position never overwrites unrelated text. Returns null when
 * the markdown can't be found.
 */
const findCurrentRange = (
  view: EditorView,
  range: SourceRange,
  options?: ReplaceOptions,
): SourceRange | null => {
  const doc = view.state.doc;
  const expectedContent = options?.expectedMarkdown
    ? codeContent(options.expectedMarkdown).trim()
    : "";

  // Nothing to check against: trust the positions
  if (!expectedContent) {
    return { from: range.from, to: range.to };
  }

  const rangeIsInDocument =
    range.from >= 0 && range.to <= doc.length && range.from <= range.to;
  const rangeStillHoldsIt =
    rangeIsInDocument &&
    codeContent(doc.sliceString(range.from, range.to)).trim() ===
      expectedContent;

  if (rangeStillHoldsIt) {
    return { from: range.from, to: range.to };
  }

  // Search for the markdown, closest to where the widget is shown
  const searchText = `\`${expectedContent}\``;
  const anchor = Math.min(
    Math.max(positionOfElement(view, options?.dom) ?? range.from, 0),
    doc.length,
  );
  const distanceFromAnchor = (position: number) => Math.abs(position - anchor);

  /** The closest match on one line, or null */
  const closestMatchOnLine = (lineNumber: number): number | null => {
    const line = doc.line(lineNumber);
    let closest: number | null = null;

    for (
      let index = line.text.indexOf(searchText);
      index !== -1;
      index = line.text.indexOf(searchText, index + 1)
    ) {
      const position = line.from + index;

      if (
        closest === null ||
        distanceFromAnchor(position) < distanceFromAnchor(closest)
      ) {
        closest = position;
      }
    }

    return closest;
  };

  // The widget's own line is the likely place, so search it first. Then go
  // through the other lines one by one, instead of copying the whole note.
  const anchorLine = doc.lineAt(anchor).number;
  let closest = closestMatchOnLine(anchorLine);

  if (closest === null) {
    for (let lineNumber = 1; lineNumber <= doc.lines; lineNumber++) {
      if (lineNumber === anchorLine) {
        continue;
      }

      const position = closestMatchOnLine(lineNumber);

      if (
        position !== null &&
        (closest === null ||
          distanceFromAnchor(position) < distanceFromAnchor(closest))
      ) {
        closest = position;
      }
    }
  }

  if (closest === null) {
    return null;
  }

  return { from: closest, to: closest + searchText.length };
};

/**
 * Replace a widget's inline code in the editor with new markdown.
 *
 * `buildMarkdown` receives "`" when the code at the range includes its
 * backticks (so the new text needs them too), and "" when it doesn't.
 */
export const replaceInlineCode = (
  view: EditorView,
  range: SourceRange,
  buildMarkdown: (wrap?: string) => string,
  options?: ReplaceOptions,
) => {
  const currentRange = findCurrentRange(view, range, options);
  if (!currentRange) {
    return;
  }

  const currentText = view.state.doc.sliceString(
    currentRange.from,
    currentRange.to,
  );
  const wrap = isWrappedInBackticks(currentText) ? "`" : "";

  view.dispatch({
    changes: [
      {
        from: currentRange.from,
        to: currentRange.to,
        insert: buildMarkdown(wrap),
      },
    ],
  });
};

/**
 * Put the cursor at the end of an element's inline code. A cursor that
 * touches the code makes Live Preview show its markdown, ready to edit.
 */
export const revealMarkdown = (view: EditorView, range: SourceRange) => {
  const position = range.to;

  view.dispatch({
    selection: { anchor: position, head: position },
  });

  // Workaround: while the widget is being swapped for its markdown, the
  // first cursor placement doesn't always land where it should. Placing it
  // again a moment later does.
  setTimeout(() => {
    // The editor may have been closed, or the note shortened, meanwhile
    if (view.dom && !view.dom.isConnected) {
      return;
    }

    if (view.state && position > view.state.doc.length) {
      return;
    }

    view.dispatch({
      selection: { anchor: position, head: position },
    });
  }, 33);
};
