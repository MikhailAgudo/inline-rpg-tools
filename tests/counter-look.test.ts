import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { CounterWidget, LimitedCounterWidget } from "../src/inline/widgets";

describe("the round counter buttons", () => {
  it("says what the buttons of a counter do", () => {
    const counter = new CounterWidget({ markdown: "`4`" });
    counter.generateDOM({});

    expect(counter.minusEl.getAttribute("aria-label")).toBe(
      "Subtract 1 (Shift-click or right-click: 10)",
    );
    expect(counter.plusEl.getAttribute("aria-label")).toBe(
      "Add 1 (Shift-click or right-click: 10)",
    );
  });

  it("says that right-click changes the maximum of a limited counter", () => {
    const counter = new LimitedCounterWidget({ markdown: "`3/10`" });
    counter.generateDOM({});

    expect(counter.minusEl.getAttribute("aria-label")).toBe(
      "Subtract 1 (Shift-click: 10)\nRight-click: lower the maximum",
    );
    expect(counter.plusEl.getAttribute("aria-label")).toBe(
      "Add 1 (Shift-click: 10)\nRight-click: raise the maximum",
    );
  });

  it("draws minus, number, plus, in that order", () => {
    for (const counter of [
      new CounterWidget({ markdown: "`4`" }),
      new LimitedCounterWidget({ markdown: "`3/10`" }),
    ]) {
      counter.generateDOM({});

      expect(Array.from(counter.el.children)).toEqual([
        counter.minusEl,
        counter.valueEl,
        counter.plusEl,
      ]);
      expect(counter.minusEl.getAttribute("data-icon")).toBe("minus");
      expect(counter.plusEl.getAttribute("data-icon")).toBe("plus");
    }
  });

  it("hides the buttons of a locked counter", () => {
    const scss = readFileSync(
      resolve(__dirname, "../src/styles/plugin.scss"),
      "utf8",
    );
    const lockedRules = scss.slice(
      scss.indexOf("&.srt-count-disabled"),
      scss.indexOf(".srt-track {"),
    );

    expect(lockedRules).toMatch(/\.clickable-icon \{\s*display: none;/);
  });
});
