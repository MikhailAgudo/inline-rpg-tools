/**
 * What dice, counters, tracks and clocks have in common.
 *
 * A widget is a plain class that knows how to
 *   1. read its markdown (in the constructor),
 *   2. draw itself and react to clicks (`generateDOM`), and
 *   3. write its current state back as markdown (`toMarkdown`).
 *
 * Widgets don't know where they are shown. Live Preview (../live) and
 * Reading view (../read) wrap them and decide how a change gets saved.
 *
 * Every interactive widget can be locked in two ways:
 *   - with a leading `!` in the markdown (`!3/10`). The "Lock" menu item
 *     adds or removes it.
 *   - with the "Lock all inline elements" setting, which never changes the
 *     markdown.
 * A locked widget ignores clicks that would change its value. Style changes
 * (color, size, ...) still work.
 */

import { ClickOrKeyEvent, DomOptions, WidgetOptions } from "./types";
import { MenuOption } from "./menu";

export abstract class InteractiveWidget {
  /** Locked through a leading `!` in the markdown */
  lockedInMarkdown = false;

  /** Locked through the plugin settings (never written to the markdown) */
  readonly lockedBySettings: boolean;

  /**
   * Set when a change (color, size, shape, ...) can't be shown by updating
   * the existing elements, so the view has to draw the widget again.
   */
  needsRedraw = false;

  /**
   * The widget's root element, created by `generateDOM`. The `!` tells
   * TypeScript it is set there instead of in the constructor.
   */
  el!: HTMLElement;

  /** CSS class that greys the widget out while it is locked */
  protected abstract readonly lockedCssClass: string;

  constructor(options: WidgetOptions) {
    this.lockedBySettings = !!options.lockedBySettings;
  }

  get isLocked(): boolean {
    return this.lockedInMarkdown || this.lockedBySettings;
  }

  /**
   * True while dice roll or cards are drawn. The result isn't saved yet, so the
   * element has to stay on screen until then (see ../read/redraws.ts).
   */
  get isAnimating(): boolean {
    return false;
  }

  /** Draw the widget into `this.el` and set up its click handlers */
  abstract generateDOM(options: DomOptions): void;

  /**
   * The widget's current state as markdown: "3/10". Pass "`" as `wrap` to
   * get it as inline code: "`3/10`".
   */
  abstract toMarkdown(wrap?: string): string;

  /** Show or hide the locked look */
  protected updateLockedClass() {
    // Nothing to update before `generateDOM` has run
    if (!this.el) {
      return;
    }

    this.el.classList.toggle(this.lockedCssClass, this.isLocked);
  }

  /** The "Lock" menu item, which adds or removes the `!` in the markdown */
  protected lockMenuOption(
    onChange?: (event: ClickOrKeyEvent) => void,
  ): MenuOption {
    return {
      title: "Lock",
      checked: this.lockedInMarkdown,
      onClick: (event) => {
        this.lockedInMarkdown = !this.lockedInMarkdown;
        this.updateLockedClass();
        onChange?.(event);
      },
    };
  }
}
