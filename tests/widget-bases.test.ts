import { describe, expect, it } from "vitest";
import {
  ClockWidget,
  LimitedCounterWidget,
  CounterWidget,
  DiceWidget,
  TabStopWidget,
  TrackWidget,
} from "../src/inline/widgets";

describe("counter widget models", () => {
  it("parses signed integer counters and serializes them canonically", () => {
    const counter = new CounterWidget({ markdown: "`-12`" });
    expect(counter.value).toBe(-12);
    expect(counter.toMarkdown("`")).toBe("`-12`");
  });

  it("clamps a limited counter to its maximum and preserves its wrapper", () => {
    const counter = new LimitedCounterWidget({ markdown: "`12/9`" });
    expect(counter.value).toBe(9);
    expect(counter.max).toBe(9);
    expect(counter.toMarkdown("`")).toBe("`9/9`");
  });

  it("preserves negative signed values in limited counters", () => {
    const counter = new LimitedCounterWidget({ markdown: "`-2/5`" });
    expect(counter.value).toBe(-2);
    expect(counter.toMarkdown()).toBe("-2/5");
  });
});

describe("track and clock widget models", () => {
  it("normalizes track aliases and retains circle, size, and color options", () => {
    const track = new TrackWidget({
      markdown: "`smcircles,blue: 3/5`",
      markEveryFifth: false,
    });
    expect(track.shape).toBe("circles");
    expect(track.value).toBe(3);
    expect(track.max).toBe(5);
    expect(track.size).toBe(16);
    expect(track.color).toBe("blue");
    expect(track.markEveryFifth).toBe(false);
    expect(track.toMarkdown("`")).toBe("`circles,blue,16: 3/5`");
  });

  it("clamps track lengths and values to the supported range", () => {
    const track = new TrackWidget({
      markdown: "`boxes: 400/999`",
      markEveryFifth: true,
    });
    expect(track.max).toBe(200);
    expect(track.value).toBe(200);
    expect(track.toMarkdown()).toBe("boxes: 200/200");
  });

  it("clamps clocks and preserves custom colors and sizes", () => {
    const clock = new ClockWidget({
      markdown: "`lgclock,#fb464c,24: 20/30`",
    });
    expect(clock.max).toBe(16);
    expect(clock.value).toBe(16);
    expect(clock.color).toBe("#fb464c");
    expect(clock.size).toBe(24);
    expect(clock.toMarkdown("`")).toBe("`clock,#fb464c,24: 16/16`");
  });

  it("keeps clock values nonnegative and gives a zero maximum one segment", () => {
    const clock = new ClockWidget({ markdown: "`c: -4/0`" });
    expect(clock.value).toBe(0);
    expect(clock.max).toBe(1);
  });
});

describe("dice and spacer widget models", () => {
  it("parses dice options, modifier, advantage, and roll detail text", () => {
    const dice = new DiceWidget({
      markdown: "`2d6/a+3,red,40,show: 5, 6, 3 (9)`",
    });
    expect(dice.quantity).toBe(2);
    expect(dice.max).toBe(6);
    expect(dice.advantage).toBe("a");
    expect(dice.modifier).toBe(3);
    expect(dice.color).toBe("red");
    expect(dice.size).toBe(40);
    expect(dice.showFormula).toBe(true);
    expect(dice.value).toBe(9);
    expect(dice.toMarkdown("`")).toBe("`2d6/a+3,red,40,show: 5, 6, 3 (9)`");
  });

  it("parses disabled Fate dice", () => {
    const fudge = new DiceWidget({ markdown: "`!dF: -1`" });
    expect(fudge.lockedInMarkdown).toBe(true);
    expect(fudge.dieType).toBe("fudge");
    expect(fudge.min).toBe(-1);
    expect(fudge.max).toBe(1);
    expect(fudge.value).toBe(-1);
    expect(fudge.toMarkdown("`")).toBe("`!dF: -1`");
  });

  it("enforces a minimum rendered die size", () => {
    const dice = new DiceWidget({ markdown: "`d20,2: 10`" });
    expect(dice.size).toBe(10);
    expect(dice.toMarkdown()).toBe("d20,10: 10");
  });

  it("round-trips the number of spaces in alignment spans", () => {
    const saved: number[] = [];
    const spacer = new TabStopWidget({
      markdown: "`   `",
      initialWidth: 45,
      updateInitialWidth: (width) => saved.push(width),
    });
    expect(spacer.tabStopCount).toBe(3);
    expect(spacer.width).toBe(45);
    expect(spacer.toMarkdown("`")).toBe("`   `");
    spacer.updateInitialWidth(60);
    expect(saved).toEqual([60]);
  });
});
