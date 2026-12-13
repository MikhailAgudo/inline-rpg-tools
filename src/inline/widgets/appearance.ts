/**
 * Colors and sizes, shared by the dice, track and clock widgets.
 */

import { capitalize } from "../../utils";
import { MenuEntry, SEPARATOR } from "./menu";
import { ClickOrKeyEvent } from "./types";

/** Obsidian's theme colors. CSS has them as `--color-red` and so on. */
export const KNOWN_COLORS = [
  "red",
  "orange",
  "yellow",
  "green",
  "cyan",
  "blue",
  "purple",
  "pink",
];

/**
 * Turn a color from the markdown into a CSS color. Theme colors follow the
 * user's theme; anything else (like "#fb464c") is used as written.
 */
export const toCssColor = (color: string): string =>
  KNOWN_COLORS.includes(color) ? `var(--color-${color})` : color;

/** The sizes, in pixels, a widget offers in its Size menu */
export type SizeOptions = {
  /** "Decrease" doesn't go below this, and smaller sizes are raised to it */
  minimum: number;

  /** The size when the markdown doesn't give one */
  default: number;

  small: number;
  large: number;
};

/** How many pixels "Increase" and "Decrease" change the size by */
export const SIZE_STEP = 8;

/** The size an old size prefix stands for: "s"/"sm" → small, "l"/"lg" → large */
export const sizeFromLegacyPrefix = (
  prefix: string,
  sizes: SizeOptions,
): number => {
  if (prefix.startsWith("s")) {
    return sizes.small;
  }

  if (prefix.startsWith("l")) {
    return sizes.large;
  }

  return sizes.default;
};

/**
 * Read style parameters: a number is a size in pixels, anything else is a
 * color. When there are several of either, the last one wins.
 */
export const parseStyleParameters = (
  parameters: string[],
  startingSize: number,
): { color: string; size: number } => {
  let color = "";
  let size = startingSize;

  for (const parameter of parameters) {
    const isNumber = /^\d+$/.test(parameter);

    if (isNumber) {
      // A size of 0 makes no sense: keep the size we had
      size = parseInt(parameter) || size;
    } else {
      color = parameter;
    }
  }

  return { color, size };
};

/**
 * Write style parameters back: ",red,30". The default color and size are
 * left out, to keep the markdown short.
 */
export const styleParametersToMarkdown = (
  color: string,
  size: number,
  sizes: SizeOptions,
): string => {
  const colorParameter = color ? `,${color}` : "";
  const sizeParameter = size !== sizes.default ? `,${size}` : "";

  return colorParameter + sizeParameter;
};

/** A widget whose color can be changed from its menu */
type ColorableWidget = { color: string; needsRedraw: boolean };

/** A widget whose size can be changed from its menu */
type ResizableWidget = { size: number; needsRedraw: boolean };

/** The "Color" submenu: Default, then every theme color */
export const colorSubmenu = (
  widget: ColorableWidget,
  onChange?: (event: ClickOrKeyEvent) => void,
): MenuEntry[] => {
  const setColor = (color: string, event: ClickOrKeyEvent) => {
    widget.color = color;

    // The widget's shapes have to be drawn again in the new color
    widget.needsRedraw = true;

    onChange?.(event);
  };

  return [
    {
      title: "Default",
      checked: widget.color === "",
      onClick: (event) => setColor("", event),
    },
    ...KNOWN_COLORS.map(
      (color): MenuEntry => ({
        title: capitalize(color),
        checked: widget.color === color,
        onClick: (event) => setColor(color, event),
      }),
    ),
  ];
};

/** The "Size" submenu: Default, Small, Large, Increase and Decrease */
export const sizeSubmenu = (
  widget: ResizableWidget,
  sizes: SizeOptions,
  onChange?: (event: ClickOrKeyEvent) => void,
): MenuEntry[] => {
  const setSize = (size: number, event: ClickOrKeyEvent) => {
    widget.size = size;

    // The widget's shapes have to be drawn again at the new size
    widget.needsRedraw = true;

    onChange?.(event);
  };

  return [
    {
      title: "Default",
      checked: widget.size === sizes.default,
      onClick: (event) => setSize(sizes.default, event),
    },
    {
      title: "Small",
      checked: widget.size === sizes.small,
      onClick: (event) => setSize(sizes.small, event),
    },
    {
      title: "Large",
      checked: widget.size === sizes.large,
      onClick: (event) => setSize(sizes.large, event),
    },
    SEPARATOR,
    {
      title: "Increase",
      onClick: (event) => setSize(widget.size + SIZE_STEP, event),
    },
    {
      title: "Decrease",
      onClick: (event) => {
        const smallerSize = Math.max(sizes.minimum, widget.size - SIZE_STEP);

        // Already as small as it gets: nothing changes, nothing to save
        if (smallerSize === widget.size) {
          return;
        }

        setSize(smallerSize, event);
      },
    },
  ];
};
