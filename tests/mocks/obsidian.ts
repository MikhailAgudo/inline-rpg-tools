import { StateField } from "@codemirror/state";

export class MenuItemMock {
  title: string | DocumentFragment = "";
  checked = false;
  disabled = false;
  click?: (event: MouseEvent) => void;
  submenu?: MenuMock;

  setTitle(title: string | DocumentFragment) {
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

  showAtPosition() {
    (globalThis as any).__lastObsidianMenu = this;
    return this;
  }
}

export { MenuMock as Menu };

export class TFile {
  constructor(public path = "") {}
}

export class MarkdownView {}

export class PluginSettingTab {
  app: any;
  plugin: any;
  containerEl: HTMLElement;

  constructor(app: any, plugin: any) {
    this.app = app;
    this.plugin = plugin;
    this.containerEl = document.createElement("div");
  }

  display(): void {}
}

export class ToggleComponentMock {
  value = false;
  disabled = false;
  tooltip = "";
  onChangeCb?: (value: boolean) => unknown;

  setValue(value: boolean) {
    this.value = value;
    return this;
  }

  setDisabled(disabled: boolean) {
    this.disabled = disabled;
    return this;
  }

  setTooltip(tooltip: string) {
    this.tooltip = tooltip;
    return this;
  }

  onChange(cb: (value: boolean) => unknown) {
    this.onChangeCb = cb;
    return this;
  }
}

export class SliderComponentMock {
  value = 0;
  limits: [number, number, number] = [0, 100, 1];
  onChangeCb?: (value: number) => unknown;

  setLimits(min: number, max: number, step: number) {
    this.limits = [min, max, step];
    return this;
  }

  setValue(value: number) {
    this.value = value;
    return this;
  }

  setDynamicTooltip() {
    return this;
  }

  onChange(cb: (value: number) => unknown) {
    this.onChangeCb = cb;
    return this;
  }
}

export class Setting {
  containerEl: HTMLElement;
  name = "";
  desc: string | DocumentFragment = "";
  isHeading = false;
  disabled = false;
  classes: string[] = [];
  toggles: ToggleComponentMock[] = [];
  sliders: SliderComponentMock[] = [];

  constructor(containerEl: HTMLElement) {
    this.containerEl = containerEl;
    const list = ((containerEl as any).__obsidianSettings ??= []);
    list.push(this);
  }

  setName(name: string) {
    this.name = name;
    return this;
  }

  setDesc(desc: string | DocumentFragment) {
    this.desc = desc;
    return this;
  }

  setHeading() {
    this.isHeading = true;
    return this;
  }

  setDisabled(disabled: boolean) {
    this.disabled = disabled;
    return this;
  }

  setClass(cls: string) {
    this.classes.push(cls);
    return this;
  }

  addToggle(cb: (toggle: ToggleComponentMock) => unknown) {
    const toggle = new ToggleComponentMock();
    cb(toggle);
    this.toggles.push(toggle);
    return this;
  }

  addSlider(cb: (slider: SliderComponentMock) => unknown) {
    const slider = new SliderComponentMock();
    cb(slider);
    this.sliders.push(slider);
    return this;
  }
}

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
