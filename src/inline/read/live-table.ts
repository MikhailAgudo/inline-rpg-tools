/**
 * Elements in a table while the note is being edited (Live Preview).
 *
 * Obsidian draws such a table itself, and has the Reading view code draw what
 * is in its cells. So these elements are Reading view widgets, although they
 * are on screen in the middle of an editor. They need two things that other
 * Reading view widgets don't:
 *
 *   - Their changes have to go into the editor. The editor holds its own copy
 *     of the note, so a change written to the file would soon be overwritten
 *     with the editor's older text.
 *   - A click on them must not reach the table, which would open the cell to
 *     type in it and put the old text back.
 */

import { EditorView } from "@codemirror/view";
import { MarkdownPostProcessorContext } from "obsidian";
import { findElementInLines } from "../../utils/replace-in-file";

/** The element Obsidian puts around a table in Live Preview */
const LIVE_TABLE = ".cm-table-widget";

/** The parts of our elements that do something when clicked */
const CLICKABLE_PARTS = "button, .srt-draw";

/** One cell of a table in Live Preview */
export type LiveTableCell = {
  /** The element around the table. It stays when the table is drawn again. */
  tableEl: HTMLElement;

  /** Counted from 0, which is the header */
  row: number;

  /** Counted from 0 */
  column: number;
};

/**
 * The cell of a Live Preview table that is being drawn, or null when it is
 * another part of a note.
 *
 * Ask this when the cell is drawn and remember the answer. A die rolls for
 * half a second, and Obsidian may draw the table again in the meantime. The
 * cell that was clicked is no longer on screen then.
 */
export const findLiveTableCell = (
  sectionEl: HTMLElement,
  context: MarkdownPostProcessorContext,
): LiveTableCell | null => {
  // What all of this is drawn into. Obsidian's type definitions leave it out.
  const { containerEl } = context as { containerEl?: HTMLElement };

  const cellEl = sectionEl.closest<HTMLTableCellElement>("td, th");
  const rowEl = cellEl?.closest("tr");

  if (!containerEl?.matches(LIVE_TABLE) || !cellEl || !rowEl) {
    return null;
  }

  return {
    tableEl: containerEl,
    row: rowEl.rowIndex,
    column: cellEl.cellIndex,
  };
};

/**
 * Keep Obsidian from opening the table cell for typing when one of our
 * buttons is pressed. Call this when the mouse button or finger goes down:
 * Obsidian leaves the press alone when its default action is prevented.
 *
 * Other parts, like the number of a counter, still open the cell, so the
 * markdown can be edited.
 */
export const keepTableCellClosed = (event: PointerEvent) => {
  const pressedEl = event.target as HTMLElement | null;
  const clickableEl = pressedEl?.closest?.(CLICKABLE_PARTS);

  // The right mouse button opens our menu, never the cell
  const isMainButton = event.button === 0;

  if (isMainButton && clickableEl?.closest(LIVE_TABLE)) {
    event.preventDefault();
  }
};

/**
 * Where a cell's text starts and ends in its line, or null when the line has
 * fewer cells. Columns count from 0.
 *
 *   | North | `d20` |      column 1 is " `d20` "
 *
 * A `|` that is part of a cell's text is written as `\|`, as in the link
 * `[[Note\|name]]`, and doesn't start a new cell.
 */
export const findCellInRow = (
  rowText: string,
  column: number,
): { from: number; to: number } | null => {
  // Match every `|`, but also every backslash together with the character
  // after it. That way, the `|` of a `\|` isn't seen as a separator.
  const separators = Array.from(rowText.matchAll(/\\.|\|/g))
    .filter((match) => match[0] === "|")
    .map((match) => match.index);

  // The `|` at the start and the end of a row may be left out
  const startsWithSeparator = rowText.trimStart().startsWith("|");
  const cellStarts = separators.map((position) => position + 1);
  if (!startsWithSeparator) {
    cellStarts.unshift(0);
  }

  const from = cellStarts[column];
  if (from === undefined) {
    return null;
  }

  const to = separators.find((position) => position >= from) ?? rowText.length;

  return { from, to };
};

export type ReplaceInLiveTableOptions = {
  /** The cell with the element in it */
  cell: LiveTableCell;

  /** Pattern that matches every element of this type */
  regex: RegExp;

  /** Its place among the elements of its type in the cell, from 0 */
  replaceIndex: number;

  /** The element's markdown as the widget last saw it */
  expectedText: string;

  /** The markdown that replaces it */
  newValue: string;
};

/**
 * Replace one element of a Live Preview table in the editor.
 *
 * Only the element's own text is changed. Obsidian then draws that one cell
 * again and leaves the rest of the table alone.
 *
 * Returns whether the note was changed. When the element isn't where it is
 * expected, nothing is changed.
 */
export const replaceInLiveTable = (
  options: ReplaceInLiveTableOptions,
): boolean => {
  const { tableEl, row, column } = options.cell;

  // Start from the outside to get the note's editor, because a cell that is
  // open for typing has an editor of its own inside the table
  const editorEl = tableEl.closest<HTMLElement>(".cm-editor");
  const editor = editorEl && EditorView.findFromDOM(editorEl);
  if (!editor) {
    return false;
  }

  // The line below the header (`| --- | --- |`) isn't a row on screen, so the
  // rows after it are one line further down
  const doc = editor.state.doc;
  const headerLine = doc.lineAt(editor.posAtDOM(tableEl)).number;
  const lineNumber = row === 0 ? headerLine : headerLine + row + 1;
  if (lineNumber > doc.lines) {
    return false;
  }

  const line = doc.line(lineNumber);
  const cellRange = findCellInRow(line.text, column);
  if (!cellRange) {
    return false;
  }

  const cellText = line.text.slice(cellRange.from, cellRange.to);
  const element = findElementInLines([cellText], {
    lineStart: 0,
    lineEnd: 0,
    regex: options.regex,
    replaceIndex: options.replaceIndex,
    expectedText: options.expectedText,
  });
  if (!element) {
    return false;
  }

  const from = line.from + cellRange.from + element.column;

  editor.dispatch({
    changes: {
      from,
      to: from + element.text.length,
      insert: options.newValue,
    },
  });

  return true;
};
