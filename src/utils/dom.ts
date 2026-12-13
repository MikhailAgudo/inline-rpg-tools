/**
 * Small DOM helpers.
 */

/**
 * The document to create new elements in.
 *
 * Obsidian can show notes in popout windows, and each window has its own
 * `document`. Obsidian's `activeDocument` is the focused window's document.
 * Outside Obsidian (in tests) it doesn't exist, so fall back to `document`.
 */
export const currentDocument = (): Document =>
  typeof activeDocument !== "undefined" ? activeDocument : document;

/**
 * Create a widget's root element: a <span> in the given document (the
 * window the widget will be shown in), or in the current one.
 */
export const createRootElement = (doc?: Document): HTMLElement =>
  (doc ?? currentDocument()).createElement("span");

/**
 * Keep a click inside a widget to the widget: the browser doesn't run its
 * default action, and the editor underneath doesn't see the click (it would
 * move the cursor into the element and show its markdown).
 */
export const stopEvent = (event: Event) => {
  event.preventDefault();
  event.stopPropagation();
};
