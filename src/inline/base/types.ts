import { Menu, MenuItem } from "obsidian";

export type DomOptions = {
  onFocus?: () => void;
  onChange?: (event?: MouseEvent) => void;
  /** Document to create elements in, so widgets work in popout windows */
  doc?: Document;
};

/** Create a widget's root element in the right window's document */
export const createRoot = (doc?: Document): HTMLElement =>
  (doc ?? (typeof activeDocument !== "undefined" ? activeDocument : document)).createElement("span");

export interface BaseWidget {
  getText: (wrap: string) => string;
  generateDOM: (opts: DomOptions) => void;
}

export interface SubMenuItem extends MenuItem {
  setSubmenu: () => Menu;
}
