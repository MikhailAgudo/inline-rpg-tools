/**
 * Tests for the tooling upgrade (TypeScript 6, esbuild 0.28, ESLint 10).
 */

import { describe, expect, it, vi } from "vitest";
import { getWidgetLines } from "../src/inline/read/source-lines";
import { colorSubmenu } from "../src/inline/widgets/appearance";
import { CounterWidget } from "../src/inline/widgets/counter";
import type { MenuEntry, MenuOption } from "../src/inline/widgets/menu";

/** A Reading view widget whose lines are unknown, inside a callout */
const widgetInCallout = (posAtMouse: () => { line: number; ch: number }) => {
  const lines = ["before", "> [!note]", "> body", "after"];

  const el = document.createElement("span");
  const callout = document.createElement("div");
  callout.className = "callout";
  callout.appendChild(el);
  document.body.appendChild(callout);

  const widget = {
    lineStart: -1,
    lineEnd: -1,
    el,
    app: {
      workspace: {
        getActiveViewOfType: () => ({
          editor: {
            posAtMouse,
            lineCount: () => lines.length,
            getLine: (line: number) => lines[line],
          },
        }),
      },
    },
  } as any;

  return { widget, removeFromPage: () => callout.remove() };
};

describe("menu items chosen with the keyboard", () => {
  it("don't ask the editor for a mouse position", () => {
    const posAtMouse = vi.fn(() => ({ line: 2, ch: 0 }));
    const { widget, removeFromPage } = widgetInCallout(posAtMouse);

    const keyPress = new KeyboardEvent("keydown", { key: "Enter" });

    expect(getWidgetLines(widget, keyPress)).toEqual([-1, -1]);
    expect(posAtMouse).not.toHaveBeenCalled();

    removeFromPage();
  });

  it("still use the mouse position for real clicks", () => {
    const posAtMouse = vi.fn(() => ({ line: 2, ch: 0 }));
    const { widget, removeFromPage } = widgetInCallout(posAtMouse);

    const click = new MouseEvent("click", { clientX: 10, clientY: 20 });

    expect(getWidgetLines(widget, click)).toEqual([1, 2]);
    expect(posAtMouse).toHaveBeenCalledWith(click);

    removeFromPage();
  });

  it("pass the keyboard event on to the save function", () => {
    const widget = { color: "", needsRedraw: false };
    const onChange = vi.fn();

    const entries: MenuEntry[] = colorSubmenu(widget, onChange);
    const red = entries.find(
      (entry): entry is MenuOption =>
        typeof entry !== "string" && entry.title === "Red",
    );

    const keyPress = new KeyboardEvent("keydown", { key: "Enter" });
    red?.onClick?.(keyPress);

    expect(widget.color).toBe("red");
    expect(onChange).toHaveBeenCalledWith(keyPress);
  });
});

describe("class fields", () => {
  it("follow the JavaScript standard, like the bundled plugin", () => {
    // With standard class fields, a field without a value still exists on
    // the object (as undefined). Older TypeScript settings left it out, so
    // the tests behaved differently from the plugin built by esbuild.
    const counter = new CounterWidget({ markdown: "`3`" });

    expect(Object.prototype.hasOwnProperty.call(counter, "minusEl")).toBe(true);
    expect(counter.minusEl).toBeUndefined();
  });
});
