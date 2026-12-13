/**
 * Progress clock: a circle cut into segments that fill up clockwise.
 *
 *   `clock: 2/6`           2 of 6 segments filled
 *   `c: 4`                 4 empty segments (the same as `clock: 0/4`)
 *   `clock,blue,60: 1/4`   blue, 60 pixels wide
 *   `!clock: 2/6`          locked
 *
 * Names: `c`, `cl` and `clock`. Notes from older versions may also have a
 * size prefix: `smclock`, `lgc`.
 *
 * Click to fill the next segment, Shift-click to empty the last filled one.
 * Right-click for the menu.
 */

import { setTooltip } from "obsidian";
import { clamp, createRootElement, stopEvent } from "../../utils";
import {
  colorSubmenu,
  parseStyleParameters,
  SizeOptions,
  sizeFromLegacyPrefix,
  sizeSubmenu,
  styleParametersToMarkdown,
  toCssColor,
} from "./appearance";
import { InteractiveWidget } from "./interactive-widget";
import { createMenu, editMenuEntries, SEPARATOR } from "./menu";
import {
  LEGACY_SIZE_PREFIX_SYNTAX,
  LOCK_MARK_SYNTAX,
  matchEveryCodeSpan,
  matchWholeCodeSpan,
  parseProgressMarkdown,
  PROGRESS_VALUE_SYNTAX,
  STYLE_PARAMETERS_SYNTAX,
} from "./syntax";
import { DomOptions, WidgetOptions } from "./types";

const CLOCK_SYNTAX =
  LOCK_MARK_SYNTAX +
  LEGACY_SIZE_PREFIX_SYNTAX +
  "(?:c|cl|clock)" +
  STYLE_PARAMETERS_SYNTAX +
  PROGRESS_VALUE_SYNTAX;

/** Matches inline code that is a clock: "`clock: 2/6`" */
export const CLOCK_REGEX = matchWholeCodeSpan(CLOCK_SYNTAX);

/** Finds every clock in a line of markdown */
export const CLOCK_SEARCH_REGEX = matchEveryCodeSpan(CLOCK_SYNTAX);

const MIN_SEGMENTS = 1;

/** With more segments, each one gets too thin to see */
const MAX_SEGMENTS = 16;

/** Clock sizes (the clock's width) in pixels */
const CLOCK_SIZES: SizeOptions = {
  minimum: 10,
  default: 50,
  small: 40,
  large: 80,
};

/** Width of the clock's outline in pixels */
const OUTLINE_WIDTH = 1.25;

const DEGREES_TO_RADIANS = Math.PI / 180;

export class ClockWidget extends InteractiveWidget {
  /** How many segments are filled */
  value = 0;

  /** How many segments there are */
  max = MIN_SEGMENTS;

  color = "";
  size = CLOCK_SIZES.default;

  // Created by `generateDOM`, which always runs before these are used
  btnEl!: HTMLElement;
  svgEl!: SVGElement;

  protected readonly lockedCssClass = "srt-clock-disabled";

  constructor(options: WidgetOptions) {
    super(options);
    this.parseMarkdown(options.markdown);

    this.max = clamp(this.max, MIN_SEGMENTS, MAX_SEGMENTS);
    this.value = clamp(this.value, 0, this.max);
    this.size = Math.max(this.size, CLOCK_SIZES.minimum);
  }

  private parseMarkdown(markdown: string) {
    const parts = parseProgressMarkdown(markdown);

    this.lockedInMarkdown = parts.lockedInMarkdown;
    this.value = parts.value;
    this.max = parts.max;

    // An old size prefix sets the starting size; a size parameter wins
    const style = parseStyleParameters(
      parts.styleParameters,
      sizeFromLegacyPrefix(parts.legacySizePrefix, CLOCK_SIZES),
    );
    this.color = style.color;
    this.size = style.size;
  }

  toMarkdown(wrap = ""): string {
    const lockMark = this.lockedInMarkdown ? "!" : "";
    const style = styleParametersToMarkdown(this.color, this.size, CLOCK_SIZES);

    return `${wrap}${lockMark}clock${style}: ${this.value}/${this.max}${wrap}`;
  }

  /** Change how many segments are filled. Returns false when locked. */
  private changeValue(amount: number): boolean {
    return this.setValue(this.value + amount);
  }

  /** Set how many segments are filled. Returns false when locked. */
  private setValue(newValue: number): boolean {
    if (this.isLocked) {
      return false;
    }

    this.value = clamp(newValue, 0, this.max);
    setTooltip(this.el, this.value.toString(), { delay: 0 });
    this.drawClockFace();

    return true;
  }

  /** Draw the segments, filled or empty, and the outline */
  private drawClockFace() {
    this.svgEl.empty();

    const center = this.size / 2;

    // Leave room inside the SVG for the outline
    const radius = center - 2;

    // A custom color replaces the theme's color for filled segments
    const fillColor = this.color ? toCssColor(this.color) : "";

    // A clock with one segment is a single circle
    if (this.max <= 1) {
      const isFilled = this.value > 0;
      const circleEl = this.svgEl.createSvg("circle", {
        attr: {
          cx: center,
          cy: center,
          r: radius,
          fill: isFilled ? "currentColor" : "none",
          stroke: "currentColor",
          "stroke-width": OUTLINE_WIDTH,
        },
      });

      if (fillColor && isFilled) {
        circleEl.style.fill = fillColor;
      }

      return;
    }

    const degreesPerSegment = 360 / this.max;

    for (let index = 0; index < this.max; index++) {
      const isFilled = index < this.value;
      const segmentEl = this.svgEl.createSvg("path", {
        attr: {
          d: segmentPath(center, radius, index, degreesPerSegment),
          fill: isFilled ? "currentColor" : "none",
          stroke: "currentColor",
        },
      });

      if (fillColor && isFilled) {
        segmentEl.style.fill = fillColor;
      }
    }

    // The outline goes on top, so the segments' edges don't make it uneven
    this.svgEl.createSvg("circle", {
      attr: {
        cx: center,
        cy: center,
        r: radius,
        fill: "none",
        stroke: "currentColor",
        "stroke-width": OUTLINE_WIDTH,
      },
    });
  }

  generateDOM({ onFocus, onChange, doc }: DomOptions) {
    this.el = createRootElement(doc);
    this.el.classList.add("srt-clock");
    this.updateLockedClass();

    // Hovering the clock shows how many segments are filled
    setTooltip(this.el, this.value.toString(), { delay: 0 });

    this.btnEl = this.el.createEl("button");
    this.btnEl.classList.add("clickable-icon", "srt-clock-btn");

    this.svgEl = this.btnEl.createSvg("svg", {
      cls: "srt-clock-svg",
      attr: {
        width: this.size,
        height: this.size,
      },
    });
    this.drawClockFace();

    // Click: fill the next segment. Shift-click: empty the last one.
    this.btnEl.onclick = (event) => {
      stopEvent(event);

      const amount = event.shiftKey ? -1 : 1;
      if (this.changeValue(amount)) {
        onChange?.(event);
      }
    };

    this.btnEl.oncontextmenu = (event) => {
      stopEvent(event);
      this.showMenu(event, { onChange, onFocus });
    };
  }

  private showMenu(event: MouseEvent, { onChange, onFocus }: DomOptions) {
    createMenu([
      {
        title: "Advance",
        disabled: this.isLocked,
        onClick: (event) => {
          if (this.changeValue(1)) {
            onChange?.(event);
          }
        },
      },
      {
        title: "Subtract",
        disabled: this.isLocked,
        onClick: (event) => {
          if (this.changeValue(-1)) {
            onChange?.(event);
          }
        },
      },
      SEPARATOR,
      {
        title: "Fill",
        disabled: this.isLocked,
        onClick: (event) => {
          if (this.setValue(this.max)) {
            onChange?.(event);
          }
        },
      },
      {
        title: "Reset",
        disabled: this.isLocked,
        onClick: (event) => {
          if (this.setValue(0)) {
            onChange?.(event);
          }
        },
      },
      SEPARATOR,
      { title: "Color", submenu: colorSubmenu(this, onChange) },
      { title: "Size", submenu: sizeSubmenu(this, CLOCK_SIZES, onChange) },
      SEPARATOR,
      this.lockMenuOption(onChange),
      ...editMenuEntries(onFocus),
    ]).showAtMouseEvent(event);
  }
}

/**
 * The SVG path of one pie-slice segment. Segment 0 starts at 12 o'clock and
 * the segments go clockwise.
 */
const segmentPath = (
  center: number,
  radius: number,
  index: number,
  degreesPerSegment: number,
): string => {
  // Angles in degrees, counted counter-clockwise from 3 o'clock as in math
  // class, so 12 o'clock is 90°. Going clockwise means going down from 90°.
  const startAngle = 90 - index * degreesPerSegment;
  const endAngle = 90 - (index + 1) * degreesPerSegment;

  const pointOnCircle = (angle: number): string => {
    const x = center + Math.cos(angle * DEGREES_TO_RADIANS) * radius;

    // SVG's y axis points down, so the sine is subtracted
    const y = center - Math.sin(angle * DEGREES_TO_RADIANS) * radius;

    return `${x} ${y}`;
  };

  // From the center out to the end edge, along the circle back to the
  // start edge, and back to the center
  return `M${center} ${center} ${pointOnCircle(endAngle)} A${radius} ${radius} 0 0 0 ${pointOnCircle(startAngle)}Z`;
};
