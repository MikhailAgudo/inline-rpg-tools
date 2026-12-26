/**
 * Elements in a callout while the note is being edited (Live Preview).
 *
 *   > [!note] An ambush
 *   > The orcs hit for `2d6` and `2d6`
 *
 * Obsidian draws such a callout itself, and has the Reading view code draw
 * what is in it. So these elements are Reading view widgets, although they
 * are on screen in the middle of an editor.
 *
 * Their changes go into the editor. It then draws the whole callout again
 * right away, also when another die in there is still rolling. That die moves
 * along into the new callout, so its result isn't lost.
 */

import { EditorView } from "@codemirror/view";
import { MarkdownPostProcessorContext } from "obsidian";
import { findElementInLines } from "../../utils/replace-in-file";
import { copyCalloutFolds } from "./callout-folds";
import { findContainer } from "./container";
import type { ReadingViewWidget } from "./widget";

/** The element Obsidian puts around a callout in Live Preview */
const LIVE_CALLOUT = ".cm-callout";

/**
 * The Live Preview callout that is being drawn, or null when it is another
 * part of a note.
 */
export const findLiveCallout = (
  context: MarkdownPostProcessorContext,
): HTMLElement | null => {
  const containerEl = findContainer(context);

  return containerEl?.matches(LIVE_CALLOUT) ? containerEl : null;
};

// ---------------------------------------------------------------------------
// Saving
// ---------------------------------------------------------------------------

/** The callout whose change is being saved, until it is drawn again */
let changedCalloutEl: HTMLElement | null = null;

export type ReplaceInLiveCalloutOptions = {
  /** The callout with the element in it */
  calloutEl: HTMLElement;

  /** Pattern that matches every element of this type */
  regex: RegExp;

  /** Its place among the elements of its type in the callout, from 0 */
  replaceIndex: number;

  /** The element's markdown as the widget last saw it */
  expectedText: string;

  /** The markdown that replaces it */
  newValue: string;
};

/**
 * Replace one element of a Live Preview callout in the editor.
 *
 * Returns whether the note was changed. When the element isn't where it is
 * expected, nothing is changed.
 */
export const replaceInLiveCallout = (
  options: ReplaceInLiveCalloutOptions,
): boolean => {
  const { calloutEl } = options;

  const editorEl = calloutEl.closest<HTMLElement>(".cm-editor");
  const editor = editorEl && EditorView.findFromDOM(editorEl);
  if (!editor) {
    return false;
  }

  // The part of the note that the callout is drawn in place of
  const doc = editor.state.doc;
  const block = editor.lineBlockAt(editor.posAtDOM(calloutEl));
  const firstLineNumber = doc.lineAt(block.from).number;
  const lines = doc.sliceString(block.from, block.to).split("\n");

  const element = findElementInLines(lines, {
    lineStart: 0,
    lineEnd: lines.length - 1,
    regex: options.regex,
    replaceIndex: options.replaceIndex,
    expectedText: options.expectedText,
  });
  if (!element) {
    return false;
  }

  const from = doc.line(firstLineNumber + element.line).from + element.column;

  // The editor draws the callout again before `dispatch` returns
  changedCalloutEl = calloutEl;

  try {
    editor.dispatch({
      changes: {
        from,
        to: from + element.text.length,
        insert: options.newValue,
      },
    });
  } finally {
    changedCalloutEl = null;
  }

  return true;
};

// ---------------------------------------------------------------------------
// Drawing the callout again
// ---------------------------------------------------------------------------

/** The elements in each callout, in the order of the note */
const widgetsByCallout = new WeakMap<HTMLElement, ReadingViewWidget[]>();

/**
 * Call this when a callout and the elements in it are drawn. When it is drawn
 * again because one of its elements was saved, the elements that are still
 * moving stay, and folded callouts stay open.
 */
export const continueLiveCallout = (
  calloutEl: HTMLElement,
  sectionEl: HTMLElement,
  newWidgets: ReadingViewWidget[],
) => {
  const previousWidgets =
    changedCalloutEl && widgetsByCallout.get(changedCalloutEl);

  if (!previousWidgets || !showTheSame(previousWidgets, newWidgets)) {
    widgetsByCallout.set(calloutEl, newWidgets);
    return;
  }

  const widgets = newWidgets.map((newWidget, position) => {
    const previousWidget = previousWidgets[position];

    if (!previousWidget.widget.isAnimating) {
      return newWidget;
    }

    newWidget.el.replaceWith(previousWidget.el);
    previousWidget.liveCalloutEl = calloutEl;
    return previousWidget;
  });

  widgetsByCallout.set(calloutEl, widgets);

  if (changedCalloutEl) {
    copyCalloutFolds(changedCalloutEl, sectionEl);
  }
};

/** Whether two lists of elements have the same markdown */
const showTheSame = (
  widgets: ReadingViewWidget[],
  otherWidgets: ReadingViewWidget[],
): boolean =>
  widgets.length === otherWidgets.length &&
  widgets.every(
    ({ markdown }, position) => markdown === otherWidgets[position].markdown,
  );
