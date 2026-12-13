import { setTooltip } from "obsidian";
import { capitalize, identity } from "src/utils";
import { createMenu, KNOWN_COLORS } from "./shared";
import { BaseWidget, createRoot, DomOptions } from "./types";

export const TRACK_REGEX =
  /^`!?(sm|lg|s|l)?(b|box|boxes|circle|circles)([|,]#?[\w\d]+)*: ?([+-]?\d+\/)?\d+`$/;
export const TRACK_REGEX_G =
  /`!?(sm|lg|s|l)?(b|box|boxes|circle|circles)([|,]#?[\w\d]+)*: ?([+-]?\d+\/)?\d+`/g;

const MIN_VALUE = 0;
const MIN_MAX = 1;
const MAX_MAX = 200;

const MIN_SIZE = 16;
const SIZE_DEFAULT = 22;
const SIZE_SMALL = 16;
const SIZE_LARGE = 38;

export class TrackWidgetBase implements BaseWidget {
  shape: "boxes" | "circles";
  value: number;
  max: number;
  color: string;
  size: number;
  /** Locked through the leading `!` in markdown */
  disabled: boolean;
  /** Locked globally through plugin settings (not saved to markdown) */
  locked: boolean;
  highlight: boolean;

  el: HTMLElement;
  btnEls: HTMLElement[];

  constructor(opts: {
    originalText: string;
    highlight: boolean;
    locked?: boolean;
  }) {
    this.locked = !!opts.locked;
    this.highlight = opts.highlight;

    this.parseValue(opts.originalText);

    if (this.max < MIN_MAX) this.max = MIN_MAX;
    if (this.max > MAX_MAX) this.max = MAX_MAX;
    if (this.value <= MIN_VALUE) this.value = MIN_VALUE;
    if (this.value > this.max) this.value = this.max;
    if (this.size < MIN_SIZE) this.size = MIN_SIZE;
  }

  private parseValue(text: string) {
    this.value = 0;
    this.max = 0;

    let normalized = text.replace(/^`+|`+$/g, "").trim();
    this.disabled = normalized.startsWith("!");
    if (this.disabled) normalized = normalized.substring(1);
    const parts = normalized.split(":");

    const separator = parts[0].includes("|") ? "|" : ",";
    const params = parts[0].split(separator);
    const shape = params.shift() || "";
    const shapeWithoutSizePrefix = shape.replace(/^(sm|lg|s|l)/, "");

    if (shapeWithoutSizePrefix.startsWith("c")) {
      this.shape = "circles";
    } else {
      this.shape = "boxes";
    }

    // Legacy size
    this.size = SIZE_DEFAULT;
    if (parts[0].startsWith("s")) {
      this.size = SIZE_SMALL;
    } else if (parts[0].startsWith("l")) {
      this.size = SIZE_LARGE;
    }

    for (const param of params) {
      if (param.match(/^\d+$/)) {
        this.size = parseInt(param) || this.size;
      } else {
        this.color = param;
      }
    }

    const split = parts[1].split("/");
    if (split.length > 1) {
      this.value = parseInt(split[0].trim()) || 0;
      this.max = parseInt(split[1].trim()) || 0;
    } else {
      this.value = 0;
      this.max = parseInt(split[0].trim()) || 0;
    }
  }

  get isLocked(): boolean {
    return this.disabled || this.locked;
  }

  private updateLockClass() {
    if (!this.el) return;
    this.el.classList.toggle("srt-track-disabled", this.isLocked);
  }

  private toggleDisable() {
    this.disabled = !this.disabled;
    this.updateLockClass();
  }

  getText(wrap = ""): string {
    return [
      wrap,
      this.disabled ? "!" : "",
      this.shape,
      this.color ? `,${this.color}` : "",
      this.size !== SIZE_DEFAULT ? `,${this.size}` : "",
      ": ",
      this.value.toString(),
      "/",
      this.max.toString(),
      wrap,
    ]
      .filter(identity)
      .join("");
  }

  private setValue(newValue: number): boolean {
    if (this.isLocked) return false;
    if (this.value > newValue + 1) {
      this.value = newValue + 1;
    } else if (this.value === newValue + 1) {
      this.value = newValue;
    } else {
      this.value = newValue + 1;
    }
    if (this.value <= MIN_VALUE) this.value = MIN_VALUE;
    if (this.value > this.max) this.value = this.max;
    this.updateButtons();
    return true;
  }

  private setValueTo(newValue: number): boolean {
    if (this.isLocked) return false;
    this.value = newValue;
    if (this.value <= MIN_VALUE) this.value = MIN_VALUE;
    if (this.value > this.max) this.value = this.max;
    this.updateButtons();
    return true;
  }

  private addValue(add: number): boolean {
    if (this.isLocked) return false;
    this.value += add;
    if (this.value <= MIN_VALUE) this.value = MIN_VALUE;
    if (this.value > this.max) this.value = this.max;
    this.updateButtons();
    return true;
  }

  private updateButtons() {
    let cssFill = "";
    if (this.color) {
      if (KNOWN_COLORS.includes(this.color)) {
        cssFill = `var(--color-${this.color})`;
      } else {
        cssFill = this.color;
      }
    }

    for (const i in this.btnEls) {
      const btnEl = this.btnEls[i];
      if (parseInt(i) < this.value) {
        btnEl.classList.add("active");
        if (cssFill) {
          btnEl.style.borderColor = cssFill;
          btnEl.style.backgroundColor = cssFill;
        }
      } else {
        btnEl.classList.remove("active");
        btnEl.style.borderColor = "";
        btnEl.style.backgroundColor = "";
      }
    }
  }

  generateDOM({ onFocus, onChange, doc }: DomOptions) {
    this.el = createRoot(doc);
    this.el.classList.add("srt-track");
    this.updateLockClass();
    if (this.highlight) {
      this.el.classList.add("srt-track-highlight");
    }

    const showMenu = (event: MouseEvent) => {
      createMenu([
      {
        title: "Advance",
        disabled: this.isLocked,
        onClick: (event) => {
          if (this.addValue(1)) onChange?.(event);
        },
      },
      {
        title: "Subtract",
        disabled: this.isLocked,
        onClick: (event) => {
          if (this.addValue(-1)) onChange?.(event);
        },
      },
      "-",
      {
        title: "Fill",
        disabled: this.isLocked,
        onClick: (event) => {
          if (this.setValueTo(this.max)) onChange?.(event);
        },
      },
      {
        title: "Reset",
        disabled: this.isLocked,
        onClick: (event) => {
          if (this.setValueTo(0)) onChange?.(event);
        },
      },
      "-",
      {
        title: "Color",
        subMenu: [
          {
            title: "Default",
            checked: this.color === "",
            onClick: (event) => {
              this.color = "";
              onChange?.(event);
            },
          },
          ...KNOWN_COLORS.map((color) => ({
            title: capitalize(color),
            checked: this.color === color,
            onClick: (event: MouseEvent) => {
              this.color = color;
              onChange?.(event);
            },
          })),
        ],
      },
      {
        title: "Size",
        subMenu: [
          {
            title: "Default",
            checked: this.size === SIZE_DEFAULT,
            onClick: (event) => {
              this.size = SIZE_DEFAULT;
              onChange?.(event);
            },
          },
          {
            title: "Small",
            checked: this.size === SIZE_SMALL,
            onClick: (event) => {
              this.size = SIZE_SMALL;
              onChange?.(event);
            },
          },
          {
            title: "Large",
            checked: this.size === SIZE_LARGE,
            onClick: (event) => {
              this.size = SIZE_LARGE;
              onChange?.(event);
            },
          },
          "-",
          {
            title: "Increase",
            onClick: (event) => {
              this.size += 8;
              onChange?.(event);
            },
          },
          {
            title: "Decrease",
            onClick: (event) => {
              const size = Math.max(MIN_SIZE, this.size - 8);
              if (size === this.size) return;
              this.size = size;
              onChange?.(event);
            },
          },
        ],
      },
      {
        title: "Shape",
        subMenu: [
          {
            title: "Box",
            checked: this.shape === "boxes",
            onClick: (event) => {
              this.shape = "boxes";
              onChange?.(event);
            },
          },
          {
            title: "Circle",
            checked: this.shape === "circles",
            onClick: (event) => {
              this.shape = "circles";
              onChange?.(event);
            },
          },
        ],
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

    this.btnEls = [];
    for (let i = 0; i < this.max; i++) {
      const btnEl = this.el.createEl("button");
      btnEl.style.width = `${this.size}px`;
      btnEl.style.height = `${this.size}px`;
      btnEl.classList.add(
        "clickable-icon",
        "srt-track-btn",
        `srt-track-${this.shape}`,
      );
      btnEl.onclick = (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (this.setValue(i)) onChange?.(event);
      };
      setTooltip(btnEl, (i + 1).toString(), { delay: 0 });
      this.btnEls.push(btnEl);
    }

    this.el.oncontextmenu = (event) => {
      event.preventDefault();
      event.stopPropagation();
      showMenu(event);
    };

    this.updateButtons();
  }
}
