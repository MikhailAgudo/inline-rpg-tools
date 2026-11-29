import { StateField } from "@codemirror/state";

export class MenuItemMock {
  title = "";
  checked = false;
  disabled = false;
  click?: (event: MouseEvent) => void;
  submenu?: MenuMock;

  setTitle(title: string) {
    this.title = title;
    return this;
  }

  setChecked(checked: boolean) {
    this.checked = checked;
    return this;
  }

  setDisabled(disabled: boolean) {
    this.disabled = disabled;
    return this;
  }

  onClick(click: (event: MouseEvent) => void) {
    this.click = click;
    return this;
  }

  setSubmenu() {
    this.submenu = new MenuMock();
    return this.submenu;
  }
}

export class MenuMock {
  items: Array<MenuItemMock | "separator"> = [];

  addSeparator() {
    this.items.push("separator");
    return this;
  }

  addItem(build: (item: MenuItemMock) => void) {
    const item = new MenuItemMock();
    build(item);
    this.items.push(item);
    return this;
  }

  showAtMouseEvent() {
    (globalThis as any).__lastObsidianMenu = this;
    return this;
  }
}

export { MenuMock as Menu };

export class TFile {
  constructor(public path = "") {}
}

export class MarkdownView {}

export const editorLivePreviewField = StateField.define({
  create: () => true,
  update: (value) => value,
});

export const addIcon = () => undefined;
export const removeIcon = () => undefined;
export const setIcon = (element: HTMLElement, icon: string) => {
  element.setAttribute("data-icon", icon);
};
export const setTooltip = (element: HTMLElement, text: string) => {
  element.setAttribute("aria-label", text);
};
