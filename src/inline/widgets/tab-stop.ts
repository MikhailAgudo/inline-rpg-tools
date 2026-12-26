/**
 * Tab stop: inline code with only spaces in it lines up the text after it.
 *
 *   Name: ` ` Value
 *
 * Each space jumps to the next tab stop, like the Tab key in a word
 * processor: "` `" ends at the next tab stop, "`  `" at the one after that,
 * and so on. So text after tab stops on different lines lines up.
 *
 * The browser does this by itself: each space becomes a real tab character,
 * and the CSS (.srt-space in plugin.scss) says how far apart the tab stops
 * are. So nothing has to be measured here, and the text stays lined up when
 * anything before it on the line changes.
 *
 * The "Tab stop width" setting reaches the CSS through a CSS variable, so
 * moving its slider changes every tab stop at once, without drawing them
 * again.
 */

import { createRootElement } from "../../utils";
import { DomOptions } from "./types";

/** Matches inline code with only spaces in it: "` `", "`   `" */
export const TAB_STOP_REGEX = /^` +`$/;

/** The CSS variable that .srt-space reads the tab stop width from */
const TAB_STOP_WIDTH_VARIABLE = "--srt-tab-stop-width";

/**
 * Set how far apart tab stops are, in pixels.
 *
 * This uses the main window's `document` on purpose, not `activeDocument`:
 * Obsidian copies the styles of the main window's body to popout windows.
 */
export const applyTabStopWidth = (width: number) => {
  document.body.style.setProperty(TAB_STOP_WIDTH_VARIABLE, `${width}px`);
};

/** Undo `applyTabStopWidth`, when the plugin is turned off */
export const clearTabStopWidth = () => {
  document.body.style.removeProperty(TAB_STOP_WIDTH_VARIABLE);
};

export type TabStopDomOptions = Pick<DomOptions, "onFocus" | "doc">;

export class TabStopWidget {
  /** How many tab stops to jump: the number of spaces */
  tabStopCount: number;

  /** The element with the tab characters, created by `generateDOM` */
  el!: HTMLElement;

  /** `markdown` is the inline code, with its backticks: "`  `" */
  constructor(markdown: string) {
    // "`   `" → 3 spaces
    this.tabStopCount = markdown.length - 2;
  }

  toMarkdown(wrap = ""): string {
    return `${wrap}${" ".repeat(this.tabStopCount)}${wrap}`;
  }

  generateDOM({ onFocus, doc }: TabStopDomOptions) {
    this.el = createRootElement(doc);
    this.el.classList.add("srt-space");
    this.el.textContent = "\t".repeat(this.tabStopCount);

    // Clicking the empty space edits its markdown (Live Preview only)
    this.el.onclick = () => {
      onFocus?.();
    };
  }
}
