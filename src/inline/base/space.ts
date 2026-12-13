import { BaseWidget, createRoot, DomOptions } from "./types";

export const SPACE_REGEX = /^` +`$/;

const RETRY_COUNT = 20;
const RETRY_DELAY = 2;
const TAB_SIZE = 30;

/**
 * Run a layout read and then a write. Live Preview passes CodeMirror's
 * `requestMeasure`, which batches every widget's reads before any writes.
 */
export type MeasureScheduler = (
  read: () => number,
  write: (left: number) => void,
) => void;

interface SpaceOptions {
  observe?: boolean;
  schedule?: MeasureScheduler;
}

/** Remembered spacer widths, capped so edits and scrolling can't grow it forever */
export class WidthCache<K> {
  private widths = new Map<K, number>();

  constructor(private readonly limit = 500) {}

  get(key: K): number | undefined {
    return this.widths.get(key);
  }

  set(key: K, width: number) {
    this.widths.delete(key);
    this.widths.set(key, width);
    if (this.widths.size > this.limit) {
      const oldest = this.widths.keys().next().value as K;
      this.widths.delete(oldest);
    }
  }

  get size(): number {
    return this.widths.size;
  }
}

export class SpaceWidgetBase implements BaseWidget {
  size: number;
  width: number = 0;
  updateInitialWidth: (width: number) => void;

  el: HTMLElement;

  constructor(opts: {
    originalText: string;
    initialWidth: number;
    updateInitialWidth: (width: number) => void;
  }) {
    this.size = opts.originalText.length - 2;
    this.width = opts.initialWidth;
    this.updateInitialWidth = opts.updateInitialWidth;
  }

  getText(wrap = ""): string {
    return `${wrap}${" ".repeat(this.size)}${wrap}`;
  }

  private setWidth(width: number) {
    this.width = width;
    this.updateInitialWidth(width);
    this.el.style.width = `${width}px`;
    this.el.style.minWidth = `2px`;
  }

  private schedule?: MeasureScheduler;

  private widthAt(left: number): number {
    return TAB_SIZE - (left % TAB_SIZE) + TAB_SIZE * (this.size - 1);
  }

  /**
   * Size the spacer so it ends on the next tab stop. Its position is only
   * known once it is laid out, so retry a few times before falling back.
   */
  private updateWidth(triesLeft: number) {
    if (triesLeft < 0) {
      this.setWidth(50);
      return;
    }

    const read = () => this.el.offsetLeft;
    const write = (left: number) => {
      if (left === 0) {
        this.updateWidth(triesLeft - 1);
      } else {
        this.setWidth(this.widthAt(left));
      }
    };

    if (this.schedule) {
      this.schedule(read, write);
    } else if (triesLeft === RETRY_COUNT && this.el.isConnected) {
      // Already in the page (e.g. just inserted): measure right away
      write(read());
    } else if (triesLeft === RETRY_COUNT) {
      // A detached element has no position yet; skip the forced layout read
      this.updateWidth(triesLeft - 1);
    } else {
      setTimeout(() => write(read()), RETRY_DELAY);
    }
  }

  generateDOM({ onFocus, observe, schedule, doc }: DomOptions & SpaceOptions) {
    this.schedule = schedule;
    this.el = createRoot(doc);
    this.el.classList.add("srt-space");

    if (this.width) {
      this.el.style.width = `${this.width}px`;
      this.el.style.minWidth = `2px`;
    }

    this.updateWidth(RETRY_COUNT);

    this.el.onclick = () => {
      onFocus?.();
    };

    if (observe) {
      // Measure once the element is attached. Obsidian's onNodeInserted
      // listens for this element only, works in popout windows and cleans up
      // after itself, unlike a document-wide MutationObserver.
      const el = this.el as HTMLElement & {
        onNodeInserted?: (listener: () => void, once?: boolean) => () => void;
      };
      if (typeof el.onNodeInserted === "function") {
        el.onNodeInserted(() => this.updateWidth(RETRY_COUNT), true);
      }
    }
  }
}
