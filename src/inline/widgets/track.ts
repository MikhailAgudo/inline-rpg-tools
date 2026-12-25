/**
 * Progress track: a row of boxes or circles to fill in.
 *
 *   `boxes: 2/5`          2 of 5 boxes filled
 *   `b: 5`                5 empty boxes (the same as `boxes: 0/5`)
 *   `circles: 1/3`        circles instead of boxes
 *   `boxes,red,30: 2/5`   red boxes, 30 pixels wide
 *   `!boxes: 2/5`         locked
 *
 * Names: `b`, `box`, `boxes`, `circle` and `circles`. Notes from older
 * versions may also have a size prefix: `smboxes`, `lgcircles`.
 *
 * Clicking a box fills the track up to that box. Clicking the last filled
 * box empties it again. Pointing at a box shows which boxes a click will
 * change. Right-click for the menu.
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
import { createMenu, editMenuEntries, MenuEntry, SEPARATOR } from "./menu";
import {
  LEGACY_SIZE_PREFIX_SYNTAX,
  LOCK_MARK_SYNTAX,
  matchEveryCodeSpan,
  matchWholeCodeSpan,
  parseProgressMarkdown,
  PROGRESS_VALUE_SYNTAX,
  STYLE_PARAMETERS_SYNTAX,
} from "./syntax";
import { ClickOrKeyEvent, DomOptions, WidgetOptions } from "./types";

const TRACK_SYNTAX =
  LOCK_MARK_SYNTAX +
  LEGACY_SIZE_PREFIX_SYNTAX +
  "(?:b|box|boxes|circle|circles)" +
  STYLE_PARAMETERS_SYNTAX +
  PROGRESS_VALUE_SYNTAX;

/** Matches inline code that is a progress track: "`boxes: 2/5`" */
export const TRACK_REGEX = matchWholeCodeSpan(TRACK_SYNTAX);

/** Finds every progress track in a line of markdown */
export const TRACK_SEARCH_REGEX = matchEveryCodeSpan(TRACK_SYNTAX);

const MIN_BOXES = 1;

/** Longer tracks don't fit on a line and slow the note down */
const MAX_BOXES = 200;

/**
 * Boxes are drawn in groups of five. A long track only breaks onto the next
 * line between two groups.
 */
const BOXES_PER_GROUP = 5;

/** Box sizes in pixels. The default fits inside a line of normal text. */
const TRACK_SIZES: SizeOptions = {
  minimum: 14,
  default: 18,
  small: 14,
  large: 38,
};

/**
 * Where on the screen a box was last clicked, until the mouse leaves that box.
 *
 * Reading view draws the note again after a click, and the browser then says
 * that the mouse "entered" the new box. This tells us it was there all along.
 */
let lastClickPosition: { x: number; y: number } | null = null;

const isWhereLastClickWas = (boxEl: HTMLElement): boolean => {
  if (!lastClickPosition) {
    return false;
  }

  const { x, y } = lastClickPosition;

  return boxEl.ownerDocument.elementFromPoint(x, y) === boxEl;
};

export type TrackShape = "boxes" | "circles";

export type TrackOptions = WidgetOptions & {
  /** Leave a gap after every 5th box, so long tracks are easier to count */
  markEveryFifth: boolean;
};

export class TrackWidget extends InteractiveWidget {
  shape: TrackShape = "boxes";

  /** How many boxes are filled */
  value = 0;

  /** How many boxes there are */
  max = 0;

  color = "";
  size = TRACK_SIZES.default;
  markEveryFifth: boolean;

  /** One button per box */
  btnEls: HTMLElement[] = [];

  protected readonly lockedCssClass = "srt-track-disabled";

  constructor(options: TrackOptions) {
    super(options);
    this.markEveryFifth = options.markEveryFifth;
    this.parseMarkdown(options.markdown);

    this.max = clamp(this.max, MIN_BOXES, MAX_BOXES);
    this.value = clamp(this.value, 0, this.max);
    this.size = Math.max(this.size, TRACK_SIZES.minimum);
  }

  private parseMarkdown(markdown: string) {
    const parts = parseProgressMarkdown(markdown);

    this.lockedInMarkdown = parts.lockedInMarkdown;
    this.shape = parts.name.startsWith("c") ? "circles" : "boxes";
    this.value = parts.value;
    this.max = parts.max;

    // An old size prefix sets the starting size; a size parameter wins
    const style = parseStyleParameters(
      parts.styleParameters,
      sizeFromLegacyPrefix(parts.legacySizePrefix, TRACK_SIZES),
    );
    this.color = style.color;
    this.size = style.size;
  }

  toMarkdown(wrap = ""): string {
    const lockMark = this.lockedInMarkdown ? "!" : "";
    const style = styleParametersToMarkdown(this.color, this.size, TRACK_SIZES);

    return `${wrap}${lockMark}${this.shape}${style}: ${this.value}/${this.max}${wrap}`;
  }

  /**
   * Clicking a box fills the track up to and including that box. Clicking
   * the last filled box empties it, so one click undoes a mistake.
   * Returns false when the track is locked.
   */
  private clickBox(index: number): boolean {
    return this.setValue(this.valueAfterClick(index));
  }

  /** How many boxes will be filled after a click on this box */
  private valueAfterClick(index: number): number {
    const boxNumber = index + 1;
    const isLastFilledBox = this.value === boxNumber;

    return isLastFilledBox ? index : boxNumber;
  }

  /** Mark the boxes that a click on this box will fill or empty */
  private showPreview(index: number) {
    // Right after a click, show the result of that click. The preview of the
    // next one would make it look as if the click didn't work.
    if (this.isLocked || isWhereLastClickWas(this.btnEls[index])) {
      return;
    }

    const newValue = this.valueAfterClick(index);
    const firstChange = Math.min(this.value, newValue);
    const lastChange = Math.max(this.value, newValue);

    this.btnEls.forEach((boxEl, boxIndex) => {
      const willChange = boxIndex >= firstChange && boxIndex < lastChange;

      boxEl.classList.toggle("srt-track-preview", willChange);
    });
  }

  private hidePreview() {
    for (const boxEl of this.btnEls) {
      boxEl.classList.remove("srt-track-preview");
    }
  }

  /** Change how many boxes are filled. Returns false when locked. */
  private changeValue(amount: number): boolean {
    return this.setValue(this.value + amount);
  }

  /** Set how many boxes are filled. Returns false when locked. */
  private setValue(newValue: number): boolean {
    if (this.isLocked) {
      return false;
    }

    this.value = clamp(newValue, 0, this.max);
    this.updateBoxes();

    return true;
  }

  /** Fill the first `value` boxes and empty the rest */
  private updateBoxes() {
    this.btnEls.forEach((boxEl, index) => {
      boxEl.classList.toggle("active", index < this.value);
    });

    // The preview has come true, or is out of date
    this.hidePreview();
  }

  generateDOM({ onFocus, onChange, doc }: DomOptions) {
    this.el = createRootElement(doc);
    this.el.classList.add("srt-track");
    this.el.classList.toggle("srt-track-by-five", this.markEveryFifth);
    this.updateLockedClass();

    // The stylesheet draws the boxes in the color of the text around them, or
    // in the color that was chosen for this track
    this.el.style.color = this.color ? toCssColor(this.color) : "";

    this.btnEls = [];
    let groupEl = this.el;

    for (let index = 0; index < this.max; index++) {
      if (index % BOXES_PER_GROUP === 0) {
        groupEl = this.el.createEl("span");
        groupEl.classList.add("srt-track-group");
      }

      const boxEl = groupEl.createEl("button");
      boxEl.classList.add(
        "clickable-icon",
        "srt-track-btn",
        `srt-track-${this.shape}`,
      );
      boxEl.style.width = `${this.size}px`;
      boxEl.style.height = `${this.size}px`;

      // Hovering a box shows its number, "3 of 5", and what a click will do
      setTooltip(boxEl, `${index + 1} of ${this.max}`, { delay: 0 });
      boxEl.onmouseenter = () => this.showPreview(index);
      boxEl.onmouseleave = () => {
        lastClickPosition = null;
        this.hidePreview();
      };

      boxEl.onclick = (event) => {
        stopEvent(event);
        lastClickPosition = { x: event.clientX, y: event.clientY };

        if (this.clickBox(index)) {
          onChange?.(event);
        }
      };

      this.btnEls.push(boxEl);
    }

    this.updateBoxes();

    this.el.oncontextmenu = (event) => {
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
      { title: "Size", submenu: sizeSubmenu(this, TRACK_SIZES, onChange) },
      { title: "Shape", submenu: this.shapeSubmenu(onChange) },
      SEPARATOR,
      this.lockMenuOption(onChange),
      ...editMenuEntries(onFocus),
    ]).showAtMouseEvent(event);
  }

  /** The "Shape" submenu: Box or Circle */
  private shapeSubmenu(
    onChange?: (event: ClickOrKeyEvent) => void,
  ): MenuEntry[] {
    const setShape = (shape: TrackShape, event: ClickOrKeyEvent) => {
      this.shape = shape;

      // Every box has to be drawn again in the new shape
      this.needsRedraw = true;

      onChange?.(event);
    };

    return [
      {
        title: "Box",
        checked: this.shape === "boxes",
        onClick: (event) => setShape("boxes", event),
      },
      {
        title: "Circle",
        checked: this.shape === "circles",
        onClick: (event) => setShape("circles", event),
      },
    ];
  }
}
