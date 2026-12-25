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
 * Pointing at the clock shows which segment a click will change. Right-click
 * for the menu.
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
import { forgetClick, isWhereLastClickWas, rememberClick } from "./last-click";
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

/**
 * Clock sizes (the clock's width) in pixels. The default fits inside a line of
 * normal text.
 */
const CLOCK_SIZES: SizeOptions = {
  minimum: 10,
  default: 22,
  small: 16,
  large: 44,
};

/** How high a line of normal text is in Obsidian, in pixels */
const LINE_HEIGHT = 24;

/** Width of the see-through gap between two segments, in pixels */
const GAP_WIDTH = 1.5;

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

  /** One shape for each segment, clockwise from 12 o'clock */
  segmentEls: SVGElement[] = [];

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
    this.updateSegments();

    return true;
  }

  /** Draw every segment. `updateSegments` then shows which are filled. */
  private drawSegments() {
    const radius = this.size / 2;

    for (let index = 0; index < this.max; index++) {
      // A clock with one segment is a whole circle
      const segmentEl =
        this.max === 1
          ? this.svgEl.createSvg("circle", {
              attr: { cx: radius, cy: radius, r: radius },
            })
          : this.svgEl.createSvg("path", {
              attr: { d: segmentPath(radius, index, this.max) },
            });

      segmentEl.classList.add("srt-clock-segment");
      this.segmentEls.push(segmentEl);
    }
  }

  /** Fill the first `value` segments and empty the rest */
  private updateSegments() {
    this.segmentEls.forEach((segmentEl, index) => {
      segmentEl.classList.toggle("active", index < this.value);
    });

    // Hovering the clock shows its value
    setTooltip(this.el, `${this.value} of ${this.max}`, { delay: 0 });

    // The preview has come true, or is out of date
    this.hidePreview();
  }

  /** Mark the segment that a click will fill, or a Shift-click will empty */
  private showPreview(isShiftHeld: boolean) {
    // Right after a click, show the result of that click
    if (this.isLocked || isWhereLastClickWas(this.btnEl)) {
      return;
    }

    // On a full clock there is no next segment, so nothing gets marked
    const nextEmpty = this.value;
    const lastFilled = this.value - 1;
    const segmentToChange = isShiftHeld ? lastFilled : nextEmpty;

    this.segmentEls.forEach((segmentEl, index) => {
      segmentEl.classList.toggle(
        "srt-clock-preview",
        index === segmentToChange,
      );
    });
  }

  private hidePreview() {
    for (const segmentEl of this.segmentEls) {
      segmentEl.classList.remove("srt-clock-preview");
    }
  }

  generateDOM({ onFocus, onChange, doc }: DomOptions) {
    this.el = createRootElement(doc);
    this.el.classList.add("srt-clock");
    this.el.classList.toggle("srt-clock-tall", this.size > LINE_HEIGHT);
    this.updateLockedClass();

    // The stylesheet draws the segments in the color of the text around them,
    // or in the color that was chosen for this clock
    this.el.style.color = this.color ? toCssColor(this.color) : "";

    this.btnEl = this.el.createEl("button");
    this.btnEl.classList.add("clickable-icon", "srt-clock-btn");

    this.svgEl = this.btnEl.createSvg("svg", {
      cls: "srt-clock-svg",
      attr: {
        width: this.size,
        height: this.size,
      },
    });
    this.segmentEls = [];
    this.drawSegments();
    this.updateSegments();

    // Also while the mouse moves, because Shift may be pressed or released
    // when the mouse is already on the clock
    this.btnEl.onmouseenter = (event) => this.showPreview(event.shiftKey);
    this.btnEl.onmousemove = (event) => this.showPreview(event.shiftKey);
    this.btnEl.onmouseleave = () => {
      forgetClick();
      this.hidePreview();
    };

    // Click: fill the next segment. Shift-click: empty the last one.
    this.btnEl.onclick = (event) => {
      stopEvent(event);
      rememberClick(event);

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
 * The SVG path of one segment: a slice of a pie. Segment 0 starts at 12 o'clock
 * and the segments go clockwise.
 *
 * Each slice is a bit narrower than its share of the circle. That leaves gaps
 * of `GAP_WIDTH` between the slices, through which the background shows.
 */
const segmentPath = (
  radius: number,
  index: number,
  segmentCount: number,
): string => {
  // Angles in degrees, clockwise from 12 o'clock
  const degreesPerSegment = 360 / segmentCount;
  const startAngle = index * degreesPerSegment;
  const endAngle = startAngle + degreesPerSegment;
  const middleAngle = (startAngle + endAngle) / 2;

  const pointAt = (angle: number, distanceFromCenter: number): string => {
    const radians = angle * DEGREES_TO_RADIANS;
    const x = radius + Math.sin(radians) * distanceFromCenter;

    // SVG's y axis points down, so the cosine is subtracted
    const y = radius - Math.cos(radians) * distanceFromCenter;

    return `${x} ${y}`;
  };

  // Every slice gives up half a gap on both of its straight sides. At the edge
  // of the circle, that takes this many degrees off each side...
  const halfGap = GAP_WIDTH / 2;
  const gapAngle = Math.asin(halfGap / radius) / DEGREES_TO_RADIANS;

  // ...and it moves the tip of the slice away from the center. The thinner the
  // slice, the further its tip moves.
  const halfSliceAngle = (degreesPerSegment / 2) * DEGREES_TO_RADIANS;
  const tipDistance = halfGap / Math.sin(halfSliceAngle);

  const tip = pointAt(middleAngle, tipDistance);
  const arcStart = pointAt(startAngle + gapAngle, radius);
  const arcEnd = pointAt(endAngle - gapAngle, radius);

  // From the tip out to the circle, clockwise along it, and back to the tip
  return `M${tip} L${arcStart} A${radius} ${radius} 0 0 1 ${arcEnd}Z`;
};
