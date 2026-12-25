/**
 * Remembers where the mouse clicked, until it leaves the clicked element.
 *
 * Boxes and clocks show what a click will do while the mouse is on them. Right
 * after a click, they should show the result of that click instead. The preview
 * of the next one would make it look as if the click didn't work.
 *
 * It isn't enough to remember the clicked element. Reading view draws the note
 * again after a click, and the browser then says that the mouse "entered" the
 * new element. The position tells us that the mouse was there all along.
 */

let lastClickPosition: { x: number; y: number } | null = null;
let lastClickTime = 0;

/** Call this when an element is clicked */
export const rememberClick = (event: MouseEvent) => {
  lastClickPosition = { x: event.clientX, y: event.clientY };
  lastClickTime = Date.now();
};

/** Call this when the mouse leaves an element */
export const forgetClick = () => {
  lastClickPosition = null;
};

/** How long ago the last click was, in milliseconds */
export const timeSinceLastClick = (): number => Date.now() - lastClickTime;

/** Is this element in the place that was clicked last? */
export const isWhereLastClickWas = (el: HTMLElement): boolean => {
  if (!lastClickPosition) {
    return false;
  }

  const { x, y } = lastClickPosition;

  return el.contains(el.ownerDocument.elementFromPoint(x, y));
};
