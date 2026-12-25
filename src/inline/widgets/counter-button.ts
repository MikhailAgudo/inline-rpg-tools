/**
 * The round − and + buttons, shared by the counter and the limited counter.
 */

import { setIcon, setTooltip } from "obsidian";

/**
 * How long, in milliseconds, the mouse rests on a button before its tooltip
 * shows. Long enough to keep it out of the way while clicking.
 */
const TOOLTIP_DELAY = 500;

/** Add a − or + button to a counter. The tooltip says what it does. */
export const createCounterButton = (
  counterEl: HTMLElement,
  icon: "minus" | "plus",
  tooltip: string,
): HTMLElement => {
  const buttonEl = counterEl.createEl("button");
  buttonEl.classList.add("clickable-icon");

  setIcon(buttonEl, icon);
  setTooltip(buttonEl, tooltip, { delay: TOOLTIP_DELAY });

  return buttonEl;
};
