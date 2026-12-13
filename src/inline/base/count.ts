import { setIcon } from "obsidian";
import { createMenu } from "./shared";
import { BaseWidget, createRoot, DomOptions } from "./types";

export const COUNT_REGEX = /^`!?[+-]?\d+`$/;
export const COUNT_REGEX_G = /`!?[+-]?\d+`/g;

export class CountWidgetBase implements BaseWidget {
  value: number;
  /** Locked through the leading `!` in markdown */
  disabled: boolean;
  /** Locked globally through plugin settings (not saved to markdown) */
  locked: boolean;

  el: HTMLElement;
  minusEl: HTMLElement;
  valueEl: HTMLElement;
  plusEl: HTMLElement;

  constructor(opts: { originalText: string; locked?: boolean }) {
    this.locked = !!opts.locked;
    this.parseValue(opts.originalText);
  }

  get isLocked(): boolean {
    return this.disabled || this.locked;
  }

  private parseValue(text: string) {
    let normalized = text.replace(/`/g, "").trim();
    this.disabled = normalized.startsWith("!");
    if (this.disabled) normalized = normalized.substring(1);
    this.value = parseInt(normalized) || 0;
  }

  private addValue(add: number): boolean {
    if (this.isLocked) return false;
    this.value += add;
    this.valueEl.textContent = this.value.toString();
    return true;
  }

  private updateLockClass() {
    if (!this.el) return;
    this.el.classList.toggle("srt-count-disabled", this.isLocked);
  }

  private toggleDisable() {
    this.disabled = !this.disabled;
    this.updateLockClass();
  }

  getText(wrap = ""): string {
    return `${wrap}${this.disabled ? "!" : ""}${this.value.toString()}${wrap}`;
  }

  generateDOM({ onFocus, onChange, doc }: DomOptions) {
    this.el = createRoot(doc);
    this.el.classList.add("srt-count");
    this.updateLockClass();

    this.minusEl = this.el.createEl("button");
    this.minusEl.classList.add("clickable-icon");
    setIcon(this.minusEl, "minus");

    this.valueEl = this.el.createEl("span");
    this.valueEl.textContent = this.value.toString();

    this.plusEl = this.el.createEl("button");
    this.plusEl.classList.add("clickable-icon");
    setIcon(this.plusEl, "plus");

    const change = (add: number, event: MouseEvent) => {
      if (this.addValue(add)) onChange?.(event);
    };

    const showMenu = (event: MouseEvent) => {
      createMenu([
        {
          title: "Lock",
          checked: this.disabled,
          onClick: (event) => {
            this.toggleDisable();
            onChange?.(event);
          },
        },
        onFocus ? "-" : undefined,
        onFocus
          ? {
              title: "Edit",
              onClick: () => {
                onFocus();
              },
            }
          : undefined,
      ]).showAtMouseEvent(event);
    };

    this.valueEl.onclick = () => {
      onFocus?.();
    };
    this.valueEl.oncontextmenu = (event) => {
      event.preventDefault();
      event.stopPropagation();
      showMenu(event);
    };

    this.minusEl.onclick = (event) => {
      event.preventDefault();
      event.stopPropagation();
      change(event.shiftKey ? -10 : -1, event);
    };
    this.minusEl.oncontextmenu = (event) => {
      event.preventDefault();
      event.stopPropagation();
      change(-10, event);
    };

    this.plusEl.onclick = (event) => {
      event.preventDefault();
      event.stopPropagation();
      change(event.shiftKey ? 10 : 1, event);
    };
    this.plusEl.oncontextmenu = (event) => {
      event.preventDefault();
      event.stopPropagation();
      change(10, event);
    };
  }
}
