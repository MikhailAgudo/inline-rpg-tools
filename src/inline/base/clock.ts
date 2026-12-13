import { setTooltip } from "obsidian";
import { capitalize, identity } from "src/utils";
import { createMenu, KNOWN_COLORS } from "./shared";
import { BaseWidget, createRoot, DomOptions } from "./types";

export const CLOCK_REGEX =
  /^`!?(sm|lg|s|l)?(c|cl|clock)([|,]#?[\w\d]+)*: ?([+-]?\d+\/)?\d+`$/;
export const CLOCK_REGEX_G =
  /`!?(sm|lg|s|l)?(c|cl|clock)([|,]#?[\w\d]+)*: ?([+-]?\d+\/)?\d+`/g;

const MIN_VALUE = 0;
const MIN_MAX = 1;
const MAX_MAX = 16;
const RAD = Math.PI / 180;

const MIN_SIZE = 10;
const SIZE_DEFAULT = 50;
const SIZE_SMALL = 40;
const SIZE_LARGE = 80;

export class ClockWidgetBase implements BaseWidget {
  value: number;
  max: number;
  color: string;
  size: number;
  /** Locked through the leading `!` in markdown */
  disabled: boolean;
  /** Locked globally through plugin settings (not saved to markdown) */
  locked: boolean;

  el: HTMLElement;
  btnEl: HTMLElement;
  svgEl: SVGElement;

  constructor(opts: {
    originalText: string;
    locked?: boolean;
  }) {
    this.locked = !!opts.locked;
    this.parseValue(opts.originalText);

    if (this.max < MIN_MAX) this.max = MIN_MAX;
    if (this.max > MAX_MAX) this.max = MAX_MAX;
    if (this.value <= MIN_VALUE) this.value = MIN_VALUE;
    if (this.value > this.max) this.value = this.max;
    if (this.size < MIN_SIZE) this.size = MIN_SIZE;
  }

  private parseValue(text: string) {
    this.value = MIN_VALUE;
    this.max = MIN_MAX;
    this.color = "";
    this.size = SIZE_DEFAULT;

    let normalized = text.replace(/^`+|`+$/g, "").trim();
    this.disabled = normalized.startsWith("!");
    if (this.disabled) normalized = normalized.substring(1);
    const parts = normalized.split(":");

    const separator = parts[0].includes("|") ? "|" : ",";
    const params = parts[0].split(separator);
    params.shift();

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
    this.el.classList.toggle("srt-clock-disabled", this.isLocked);
  }

  private toggleDisable() {
    this.disabled = !this.disabled;
    this.updateLockClass();
  }

  getText(wrap = ""): string {
    return [
      wrap,
      this.disabled ? "!" : "",
      "clock",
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
    this.value = newValue;
    if (this.value <= MIN_VALUE) this.value = MIN_VALUE;
    if (this.value > this.max) this.value = this.max;
    setTooltip(this.el, this.value.toString(), { delay: 0 });
    this.generateSvg();
    return true;
  }

  private addValue(add: number): boolean {
    if (this.isLocked) return false;
    this.value = this.value + add;
    if (this.value <= MIN_VALUE) this.value = MIN_VALUE;
    if (this.value > this.max) this.value = this.max;
    setTooltip(this.el, this.value.toString(), { delay: 0 });
    this.generateSvg();
    return true;
  }

  private calculatePath(
    centerX: number,
    centerY: number,
    size: number,
    index: number,
    step: number,
  ): string {
    const angleA = -index * step + 90;
    const angleB = (-index - 1) * step + 90;
    const x = centerX;
    const y = centerY;
    const cr = size;
    const cx1 = Math.cos(angleB * RAD) * cr + x;
    const cy1 = -Math.sin(angleB * RAD) * cr + y;
    const cx2 = Math.cos(angleA * RAD) * cr + x;
    const cy2 = -Math.sin(angleA * RAD) * cr + y;

    return `M${x} ${y} ${cx1} ${cy1} A${cr} ${cr} 0 0 0 ${cx2} ${cy2}Z`;
  }

  private generateSvg() {
    this.svgEl.empty();

    const center = this.size / 2;
    const radius = center - 2;

    let cssFill = "";
    if (this.color) {
      if (KNOWN_COLORS.includes(this.color)) {
        cssFill = `var(--color-${this.color})`;
      } else {
        cssFill = this.color;
      }
    }

    if (this.max <= 1) {
      const pathEl = this.svgEl.createSvg("circle", {
        attr: {
          cx: center,
          cy: center,
          r: radius,
          fill: this.value > 0 ? "currentColor" : "none",
          stroke: "currentColor",
          "stroke-width": 1.25,
        },
      });
      if (cssFill && this.value > 0) {
        pathEl.style.fill = cssFill;
      }
    } else {
      const step = 360 / this.max;
      for (let i = 0; i < this.max; i++) {
        const pathEl = this.svgEl.createSvg("path", {
          attr: {
            d: this.calculatePath(center, center, radius, i, step),
            fill: this.value > i ? "currentColor" : "none",
            stroke: "currentColor",
          },
        });
        if (cssFill && this.value > i) {
          pathEl.style.fill = cssFill;
        }
      }
      this.svgEl.createSvg("circle", {
        attr: {
          cx: center,
          cy: center,
          r: radius,
          fill: "none",
          stroke: "currentColor",
          "stroke-width": 1.25,
        },
      });
    }
  }

  generateDOM({ onFocus, onChange, doc }: DomOptions) {
    this.el = createRoot(doc);
    this.el.classList.add("srt-clock");
    this.updateLockClass();
    setTooltip(this.el, this.value.toString(), { delay: 0 });

    this.btnEl = this.el.createEl("button");
    this.btnEl.classList.add("clickable-icon", "srt-clock-btn");

    this.svgEl = this.btnEl.createSvg("svg", {
      cls: "srt-clock-svg",
      attr: {
        width: this.size || 50,
        height: this.size || 50,
      },
    });

    this.generateSvg();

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
          if (this.setValue(this.max)) onChange?.(event);
        },
      },
      {
        title: "Reset",
        disabled: this.isLocked,
        onClick: (event) => {
          if (this.setValue(0)) onChange?.(event);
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

    this.btnEl.onclick = (event) => {
      event.preventDefault();
      event.stopPropagation();
      const changed = !event.shiftKey
        ? this.addValue(1)
        : this.addValue(-1);
      if (changed) onChange?.(event);
    };
    this.btnEl.oncontextmenu = (event) => {
      event.preventDefault();
      event.stopPropagation();
      showMenu(event);
    };
  }
}
