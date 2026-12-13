import { setIcon } from "obsidian";
import { createMenu } from "./shared";
import { BaseWidget, createRoot, DomOptions } from "./types";

export const COUNT_LIMIT_REGEX = /^`!?[+-]?\d+\/[+-]?\d+`$/;
export const COUNT_LIMIT_REGEX_G = /`!?[+-]?\d+\/[+-]?\d+`/g;

const NUMBERS = Array.from({ length: 10 }, (_, i: number) => i + 1);

export class CountLimitWidgetBase implements BaseWidget {
  prefix: string = "";
  value: number;
  max: number;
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

    if (this.value > this.max) this.value = this.max;
  }

  get isLocked(): boolean {
    return this.disabled || this.locked;
  }

  private parseValue(text: string) {
    let normalized = text.replace(/`/g, "").trim();
    this.disabled = normalized.startsWith("!");
    if (this.disabled) normalized = normalized.substring(1);
    const split = normalized.split("/");
    this.value = parseInt(split[0]) || 0;
    this.max = parseInt(split[1]) || 0;
  }

  private addValue(add: number): boolean {
    if (this.isLocked) return false;
    this.value += add;
    if (this.value > this.max) this.value = this.max;
    this.valueEl.textContent = `${this.value} / ${this.max}`;
    return true;
  }

  private setValue(newValue: number): boolean {
    if (this.isLocked) return false;
    this.value = newValue;
    if (this.value > this.max) this.value = this.max;
    this.valueEl.textContent = `${this.value} / ${this.max}`;
    return true;
  }

  private addMax(add: number): boolean {
    if (this.isLocked) return false;
    this.max += add;
    if (this.value > this.max) this.value = this.max;
    this.valueEl.textContent = `${this.value} / ${this.max}`;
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
    return `${wrap}${this.disabled ? "!" : ""}${this.prefix}${this.value}/${this.max}${wrap}`;
  }

  generateDOM({ onFocus, onChange, doc }: DomOptions) {
    this.el = createRoot(doc);
    this.el.classList.add("srt-count");
    this.updateLockClass();

    this.minusEl = this.el.createEl("button");
    this.minusEl.classList.add("clickable-icon");
    setIcon(this.minusEl, "minus");

    this.valueEl = this.el.createEl("span");
    this.valueEl.textContent = `${this.value} / ${this.max}`;

    this.plusEl = this.el.createEl("button");
    this.plusEl.classList.add("clickable-icon");
    setIcon(this.plusEl, "plus");

    const showMenu = (event: MouseEvent) => {
      createMenu([
      {
        title: "Add value",
        disabled: this.isLocked,
        subMenu: NUMBERS.map((add: number) => ({
          title: `+${add}`,
          onClick: (event) => {
            if (this.addValue(add)) onChange?.(event);
          },
        })),
      },
      {
        title: "Subtract value",
        disabled: this.isLocked,
        subMenu: NUMBERS.map((add: number) => ({
          title: `-${add}`,
          onClick: (event) => {
            if (this.addValue(-add)) onChange?.(event);
          },
        })),
      },
      {
        title: "Add max",
        disabled: this.isLocked,
        subMenu: NUMBERS.map((add: number) => ({
          title: `+${add}`,
          onClick: (event) => {
            if (this.addMax(add)) onChange?.(event);
          },
        })),
      },
      {
        title: "Subtract max",
        disabled: this.isLocked,
        subMenu: NUMBERS.map((add: number) => ({
          title: `-${add}`,
          onClick: (event) => {
            if (this.addMax(-add)) onChange?.(event);
          },
        })),
      },
      "-",
      {
        title: "Reset",
        disabled: this.isLocked,
        onClick: (event) => {
          if (this.setValue(this.max)) onChange?.(event);
        },
      },
      {
        title: "Drain",
        disabled: this.isLocked,
        onClick: (event) => {
          if (this.setValue(0)) onChange?.(event);
        },
      },
      "-",
      {
        title: "Lock",
        checked: this.disabled,
        onClick: (event) => {
          this.toggleDisable();
          onChange?.(event);
        },
      },
      "-",
      {
        title: "Make clock",
        onClick: (event) => {
          this.prefix = "clock: ";
          onChange?.(event);
        },
      },
      {
        title: "Make boxes",
        onClick: (event) => {
          this.prefix = "boxes: ";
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
      const changed = event.shiftKey
        ? this.addValue(-10)
        : this.addValue(-1);
      if (changed) onChange?.(event);
    };
    this.minusEl.oncontextmenu = (event) => {
      event.preventDefault();
      event.stopPropagation();
      const changed = event.shiftKey
        ? this.addMax(-10)
        : this.addMax(-1);
      if (changed) onChange?.(event);
    };

    this.plusEl.onclick = (event) => {
      event.preventDefault();
      event.stopPropagation();
      const changed = event.shiftKey
        ? this.addValue(10)
        : this.addValue(1);
      if (changed) onChange?.(event);
    };
    this.plusEl.oncontextmenu = (event) => {
      event.preventDefault();
      event.stopPropagation();
      const changed = event.shiftKey
        ? this.addMax(10)
        : this.addMax(1);
      if (changed) onChange?.(event);
    };
  }
}
