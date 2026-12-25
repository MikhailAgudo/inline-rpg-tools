/**
 * Right-click menus, built from a plain list of entries:
 *
 *   createMenu([
 *     { title: "Advance", onClick: (event) => ... },
 *     SEPARATOR,
 *     { title: "Color", submenu: [...] },
 *   ]).showAtMouseEvent(event);
 */

import { Menu, MenuItem } from "obsidian";
import { currentDocument } from "../../utils";
import { ClickOrKeyEvent } from "./types";

/** One clickable menu item, optionally with a submenu */
export type MenuOption = {
  title: string;

  /** A few words in gray, on the right side of the item */
  note?: string;

  /** Show a check mark next to the title */
  checked?: boolean;

  /** Grey the item out */
  disabled?: boolean;

  onClick?: (event: ClickOrKeyEvent) => void;

  submenu?: MenuEntry[];
};

/** A line between groups of menu items */
export const SEPARATOR = "-";

export type MenuEntry = MenuOption | typeof SEPARATOR;

/** Obsidian has `MenuItem.setSubmenu`, but its type definitions leave it out */
type MenuItemWithSubmenu = MenuItem & {
  setSubmenu: () => Menu;
};

export const createMenu = (entries: MenuEntry[]): Menu => {
  const menu = new Menu();
  addEntries(menu, entries);
  return menu;
};

const addEntries = (menu: Menu, entries: MenuEntry[]) => {
  for (const entry of entries) {
    if (entry === SEPARATOR) {
      menu.addSeparator();
    } else {
      menu.addItem((item) => setUpItem(item as MenuItemWithSubmenu, entry));
    }
  }
};

const setUpItem = (item: MenuItemWithSubmenu, option: MenuOption) => {
  item.setTitle(
    option.note ? titleWithNote(option.title, option.note) : option.title,
  );

  if (option.checked) {
    item.setChecked(true);
  }

  if (option.disabled) {
    item.setDisabled(true);
  }

  if (option.onClick) {
    item.onClick(option.onClick);
  }

  if (option.submenu) {
    addEntries(item.setSubmenu(), option.submenu);
  }
};

/** A title with a note after it. The stylesheet moves the note to the right. */
const titleWithNote = (title: string, note: string): DocumentFragment => {
  const noteEl = currentDocument().createElement("span");
  noteEl.className = "srt-menu-note";
  noteEl.textContent = note;

  // Menus in the style of the operating system only show the text, so there
  // has to be a space in between
  const fragment = new DocumentFragment();
  fragment.append(title, " ", noteEl);

  return fragment;
};

/**
 * The "Edit" item at the end of every widget's menu. It puts the cursor into
 * the markdown, so it is only offered where there is a cursor (Live Preview).
 */
export const editMenuEntries = (onFocus?: () => void): MenuEntry[] => {
  if (!onFocus) {
    return [];
  }

  return [
    SEPARATOR,
    {
      title: "Edit",
      onClick: () => {
        onFocus();
      },
    },
  ];
};
