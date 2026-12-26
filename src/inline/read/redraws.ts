/**
 * Keeps an element on screen while its animation plays, although Reading view
 * draws the note again.
 *
 * Reading view does that shortly after every change is saved. The elements it
 * draws are new, and know only what the note says. When someone keeps clicking
 * a row of dice (`d6+`), the next die may already be rolling at that moment.
 * The new row wouldn't have that die, and a click on it would be lost, because
 * the two rows would overwrite each other's results.
 *
 * So when an element is still moving, it takes the place of the new one.
 */

import { MarkdownPostProcessorContext } from "obsidian";
import type { InlineElementType } from "../registry";
import { findContainer } from "./container";
import { LiveTableCell } from "./live-table";
import { ReadingViewWidget } from "./widget";

/** Where in a view an element is drawn */
export type ElementPlace = {
  /** The part of the view that the whole note, or the table, is drawn into */
  containerEl: HTMLElement;

  /** Tells the elements in there apart: "Note.md, line 4, dice 0" */
  name: string;
};

type PlaceOptions = {
  type: InlineElementType;

  /** Its place among the elements of its type in the section, from 0 */
  index: number;

  /** First line of its section, or -1 when unknown */
  lineStart: number;

  /** The table cell it is in, only in a note that is being edited */
  liveTableCell: LiveTableCell | null;
};

/** The place of an element, or null when it can't be told apart from others */
export const findElementPlace = (
  context: MarkdownPostProcessorContext,
  { type, index, lineStart, liveTableCell }: PlaceOptions,
): ElementPlace | null => {
  const containerEl = findContainer(context);

  if (!containerEl || (lineStart === -1 && !liveTableCell)) {
    return null;
  }

  const section = liveTableCell
    ? `row ${liveTableCell.row}, column ${liveTableCell.column}`
    : `line ${lineStart}`;

  return {
    containerEl,
    name: `${context.sourcePath}, ${section}, ${type} ${index}`,
  };
};

/** The newest widget in each place */
const widgetsByPlace = new WeakMap<
  HTMLElement,
  Map<string, ReadingViewWidget>
>();

/**
 * Draw a widget. Returns the element to show, which is the one that was there
 * before when that is still moving.
 */
export const drawOrKeep = (
  widget: ReadingViewWidget,
  place: ElementPlace | null,
): HTMLElement => {
  if (!place) {
    return widget.toDOM();
  }

  const widgets =
    widgetsByPlace.get(place.containerEl) ??
    new Map<string, ReadingViewWidget>();
  widgetsByPlace.set(place.containerEl, widgets);

  const previous = widgets.get(place.name);

  if (previous && canReplace(previous, widget)) {
    return previous.el;
  }

  widgets.set(place.name, widget);
  const el = widget.toDOM();

  // Obsidian first draws the new elements, and puts them on screen a moment
  // later. A click in between still reaches this one, although there already
  // is a newer one.
  const stayIfMoving = () => {
    const newest = widgets.get(place.name);

    if (newest && newest !== widget && canReplace(widget, newest)) {
      newest.el.replaceWith(widget.el);
      widgets.set(place.name, widget);
    }
  };

  // Wait until the widget itself has handled the click
  el.addEventListener("click", () => setTimeout(stayIfMoving, 0));

  return el;
};

/**
 * Whether an older widget should stay instead of a newer one: it is still
 * moving, the newer one isn't, and otherwise they show the same.
 */
const canReplace = (
  older: ReadingViewWidget,
  newer: ReadingViewWidget,
): boolean =>
  older.widget.isAnimating &&
  !newer.widget.isAnimating &&
  older.markdown === newer.markdown;
