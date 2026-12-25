import { afterEach } from "vitest";

/** Like Obsidian: one class per string. Several classes need an array. */
const addClasses = (el: Element, classes: string | string[] = []) => {
  for (const name of [classes].flat()) {
    if (/\s/.test(name)) {
      throw new Error(`Not a single class name: "${name}"`);
    }

    el.classList.add(name);
  }
};

Object.defineProperties(HTMLElement.prototype, {
  createEl: {
    configurable: true,
    value(this: HTMLElement, tagName: string, options?: any) {
      const el = document.createElement(tagName);
      if (options?.cls) el.className = options.cls;
      if (options?.attr) {
        for (const [name, value] of Object.entries(options.attr)) {
          el.setAttribute(name, String(value));
        }
      }
      this.appendChild(el);
      return el;
    },
  },
  createSvg: {
    configurable: true,
    value(this: HTMLElement, tagName: string, options?: any) {
      const el = document.createElementNS("http://www.w3.org/2000/svg", tagName);
      addClasses(el, options?.cls);
      if (options?.attr) {
        for (const [name, value] of Object.entries(options.attr)) {
          el.setAttribute(name, String(value));
        }
      }
      this.appendChild(el);
      return el;
    },
  },
  empty: {
    configurable: true,
    value(this: HTMLElement) {
      this.replaceChildren();
    },
  },
  findAll: {
    configurable: true,
    value(this: HTMLElement, selector: string) {
      return Array.from(this.querySelectorAll(selector));
    },
  },
});

Object.defineProperties(Element.prototype, {
  createSvg: {
    configurable: true,
    value(this: Element, tagName: string, options?: any) {
      const el = document.createElementNS("http://www.w3.org/2000/svg", tagName);
      addClasses(el, options?.cls);
      if (options?.attr) {
        for (const [name, value] of Object.entries(options.attr)) {
          el.setAttribute(name, String(value));
        }
      }
      this.appendChild(el);
      return el;
    },
  },
  empty: {
    configurable: true,
    value(this: Element) {
      this.replaceChildren();
    },
  },
});

afterEach(() => {
  delete (globalThis as any).__lastObsidianMenu;
});

if (
  typeof window !== "undefined" &&
  typeof window.cancelAnimationFrame === "function"
) {
  const originalCancelAnimationFrame =
    window.cancelAnimationFrame.bind(window);
  const safeCancelAnimationFrame = (id: number) => {
    if (typeof id === "number" && id < 0) return;
    try {
      originalCancelAnimationFrame(id);
    } catch {
      // happy-dom v12 passes numeric sentinel IDs directly to Node's clearImmediate
    }
  };
  window.cancelAnimationFrame = safeCancelAnimationFrame;
  globalThis.cancelAnimationFrame = safeCancelAnimationFrame;
}
