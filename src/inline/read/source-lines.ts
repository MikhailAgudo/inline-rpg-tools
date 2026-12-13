/**
 * Finding which lines of the note a Reading view widget came from.
 *
 * Obsidian usually tells the post-processor which lines a rendered section
 * covers. When it can't (-1), this file asks the active editor instead,
 * using the clicked element's position.
 */

import { EditorView } from "@codemirror/view";
import { App, Editor, MarkdownView, TFile } from "obsidian";
import { ClickOrKeyEvent } from "../widgets/types";

/** Obsidian's editor, with two members its type definitions leave out */
type EditorWithInternals = Editor & {
  posAtMouse?: (event: MouseEvent) => { line: number; ch: number };
  cm?: EditorView;
};

type LineRange = [lineStart: number, lineEnd: number];

const UNKNOWN_LINES: LineRange = [-1, -1];

const isQuoteLine = (text: string): boolean => text.trim().startsWith(">");

const isCalloutHeader = (text: string): boolean =>
  text.trim().startsWith("> [!");

/**
 * True for mouse events, which have a position on screen. Checks for the
 * position itself, because `instanceof MouseEvent` fails for events from
 * popout windows (each window has its own `MouseEvent` class).
 */
const isMouseEvent = (event?: ClickOrKeyEvent): event is MouseEvent =>
  !!event && "clientX" in event;

/** What a widget knows about where it came from */
export type WidgetSource = {
  /** Lines from the post-processor, or -1 when unknown */
  lineStart: number;
  lineEnd: number;
  app: App;
  file?: TFile;

  /** The widget's element, used when there is no click event */
  el?: HTMLElement;
};

/**
 * The first and last line (counted from 0) of the section a widget is in.
 * Uses the lines the post-processor knew, or else asks the editor.
 * Returns [-1, -1] when the lines can't be found.
 */
export const getWidgetLines = (
  widget: WidgetSource,
  event?: ClickOrKeyEvent,
): LineRange => {
  const linesAreKnown = widget.lineStart !== -1 && widget.lineEnd !== -1;

  if (linesAreKnown || (!event && !widget.el)) {
    return [widget.lineStart, widget.lineEnd];
  }

  return findLinesInEditor({
    app: widget.app,
    event,
    el: widget.el,
    file: widget.file,
  });
};

/**
 * The lines of a whole blockquote or callout, found by mapping its DOM
 * element to a document position and then walking over the `>` lines
 * around it.
 */
const quoteBlockLines = (
  cm: EditorView,
  blockEl: HTMLElement,
  isCallout: boolean,
): LineRange | null => {
  try {
    const position = cm.posAtDOM(blockEl);
    if (position === null || position === undefined) {
      return null;
    }

    const doc = cm.state.doc;

    // Line numbers here count from 0; CodeMirror's `doc.line` counts from 1
    const textOfLine = (lineIndex: number) => doc.line(lineIndex + 1).text;

    let lineStart = doc.lineAt(position).number - 1;

    // Walk up over the `>` lines, stopping at a callout's header line
    while (lineStart > 0) {
      if (isCallout && isCalloutHeader(textOfLine(lineStart))) {
        break;
      }

      if (!isQuoteLine(textOfLine(lineStart - 1))) {
        break;
      }

      lineStart--;
    }

    // Walk down over the `>` lines. A callout header starts a new block,
    // even without a blank line in between.
    let lineEnd = lineStart;

    while (lineEnd + 1 < doc.lines) {
      const nextLine = textOfLine(lineEnd + 1);

      if (isCalloutHeader(nextLine) || !isQuoteLine(nextLine)) {
        break;
      }

      lineEnd++;
    }

    return [lineStart, lineEnd];
  } catch (_error) {
    return null;
  }
};

const findLinesInEditor = ({
  app,
  event,
  el,
  file,
}: {
  app: App;
  event?: ClickOrKeyEvent;
  el?: HTMLElement;
  file?: TFile;
}): LineRange => {
  const view = app.workspace.getActiveViewOfType(MarkdownView);
  if (!view) {
    return UNKNOWN_LINES;
  }

  // The editor's lines only describe the widget's note when it is the same
  // note. Embeds, hover previews and canvas cards show another note, so
  // leave the lines unknown: the caller then searches that whole note.
  if (view.file && file && view.file.path !== file.path) {
    return UNKNOWN_LINES;
  }

  const target = (event?.target as HTMLElement | undefined) || el;
  const calloutEl = target?.closest?.(".callout") as HTMLElement | null;
  const quoteEl = target?.closest?.(
    "blockquote, .cm-quote, .HyperMD-quote-line",
  ) as HTMLElement | null;
  const listItemEl = target?.closest?.(
    "li, .HyperMD-list-line",
  ) as HTMLElement | null;

  const editor = view.editor as EditorWithInternals;
  const cm =
    editor?.cm || (target ? EditorView.findFromDOM(target) : undefined);

  // In Reading view the widget isn't inside the editor, so the editor's
  // positions would point at unrelated lines
  if (cm?.dom && target && !cm.dom.contains(target)) {
    return UNKNOWN_LINES;
  }

  // 1. Callouts and blockquotes: map the whole block to its lines
  if (cm && calloutEl) {
    const lines = quoteBlockLines(cm, calloutEl, true);
    if (lines) {
      return lines;
    }
  }

  if (cm && quoteEl) {
    const lines = quoteBlockLines(cm, quoteEl, false);
    if (lines) {
      return lines;
    }
  }

  // 2. List items and everything else: map the element to its line
  const mappedEl = listItemEl || target;
  if (cm && mappedEl) {
    try {
      const position = cm.posAtDOM(mappedEl);

      if (position !== null && position !== undefined) {
        const line = cm.state.doc.lineAt(position).number - 1;
        return [line, line];
      }
    } catch (_error) {
      // Try the mouse position below
    }
  }

  // 3. Last resort: the line under the mouse. A menu item chosen with the
  //    keyboard has no mouse position, so it can't use this step.
  if (!isMouseEvent(event) || typeof editor?.posAtMouse !== "function") {
    return UNKNOWN_LINES;
  }

  const mousePosition = editor.posAtMouse(event);
  if (!mousePosition) {
    return UNKNOWN_LINES;
  }

  let lineStart = mousePosition.line;
  let lineEnd = mousePosition.line;

  // In a callout or blockquote, widen to all of its `>` lines
  if ((calloutEl || quoteEl) && editor.lineCount) {
    const lineCount = editor.lineCount();

    while (lineStart > 0) {
      if (calloutEl && isCalloutHeader(editor.getLine(lineStart))) {
        break;
      }

      if (!isQuoteLine(editor.getLine(lineStart - 1))) {
        break;
      }

      lineStart--;
    }

    while (lineEnd + 1 < lineCount) {
      const nextLine = editor.getLine(lineEnd + 1);

      if (isCalloutHeader(nextLine) || !isQuoteLine(nextLine)) {
        break;
      }

      lineEnd++;
    }
  }

  return [lineStart, lineEnd];
};
