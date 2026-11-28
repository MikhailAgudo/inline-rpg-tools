import { describe, expect, it } from "vitest";
import {
  ClockWidgetBase,
  CountLimitWidgetBase,
  CountWidgetBase,
  DiceWidgetBase,
  SpaceWidgetBase,
  TrackWidgetBase,
} from "../src/inline/base";

describe("counter widget models", () => {
  it("parses signed integer counters and serializes them canonically", () => {
    const counter = new CountWidgetBase({ originalText: "`-12`" });
    expect(counter.value).toBe(-12);
    expect(counter.getText("`")).toBe("`-12`");
  });

  it("clamps a limited counter to its maximum and preserves its wrapper", () => {
    const counter = new CountLimitWidgetBase({ originalText: "`12/9`" });
    expect(counter.value).toBe(9);
    expect(counter.max).toBe(9);
    expect(counter.getText("`")).toBe("`9/9`");
  });

  it("preserves negative signed values in limited counters", () => {
    const counter = new CountLimitWidgetBase({ originalText: "`-2/5`" });
    expect(counter.value).toBe(-2);
    expect(counter.getText()).toBe("-2/5");
  });
});

describe("track and clock widget models", () => {
  it("normalizes track aliases and retains circle, size, and color options", () => {
    const track = new TrackWidgetBase({
      originalText: "`smcircles,blue: 3/5`",
      highlight: false,
    });
    expect(track.shape).toBe("circles");
    expect(track.value).toBe(3);
    expect(track.max).toBe(5);
    expect(track.size).toBe(16);
    expect(track.color).toBe("blue");
    expect(track.highlight).toBe(false);
    expect(track.getText("`")).toBe("`circles,blue,16: 3/5`");
  });

  it("clamps track lengths and values to the supported range", () => {
    const track = new TrackWidgetBase({
      originalText: "`boxes: 400/999`",
      highlight: true,
    });
    expect(track.max).toBe(200);
    expect(track.value).toBe(200);
    expect(track.getText()).toBe("boxes: 200/200");
  });

  it("clamps clocks and preserves custom colors and sizes", () => {
    const clock = new ClockWidgetBase({
      originalText: "`lgclock,#fb464c,24: 20/30`",
    });
    expect(clock.max).toBe(16);
    expect(clock.value).toBe(16);
    expect(clock.color).toBe("#fb464c");
    expect(clock.size).toBe(24);
    expect(clock.getText("`")).toBe("`clock,#fb464c,24: 16/16`");
  });

  it("keeps clock values nonnegative and gives a zero maximum one segment", () => {
    const clock = new ClockWidgetBase({ originalText: "`c: -4/0`" });
    expect(clock.value).toBe(0);
    expect(clock.max).toBe(1);
  });
});

describe("dice and spacer widget models", () => {
  it("parses dice options, modifier, advantage, and roll detail text", () => {
    const dice = new DiceWidgetBase({
      originalText: "`2d6/a+3,red,40,show: 5, 6 (9)`",
    });
    expect(dice.quantity).toBe(2);
    expect(dice.max).toBe(6);
    expect(dice.advantage).toBe("a");
    expect(dice.add).toBe(3);
    expect(dice.color).toBe("red");
    expect(dice.size).toBe(40);
    expect(dice.explicit).toBe(true);
    expect(dice.rolls).toEqual([5, 6]);
    expect(dice.value).toBe(9);
    expect(dice.getText("`")).toBe("`2d6/a+3,red,40,show: 5, 6 (9)`");
  });

  it("uses the die maximum as the initial value and parses disabled Fate dice", () => {
    const regular = new DiceWidgetBase({ originalText: "`d20`" });
    expect(regular.value).toBe(20);

    const fudge = new DiceWidgetBase({ originalText: "`!dF: -1`" });
    expect(fudge.disabled).toBe(true);
    expect(fudge.type).toBe("fudge");
    expect(fudge.min).toBe(-1);
    expect(fudge.max).toBe(1);
    expect(fudge.value).toBe(-1);
    expect(fudge.getText("`")).toBe("`!dF: -1`");
  });

  it("enforces a minimum rendered die size", () => {
    const dice = new DiceWidgetBase({ originalText: "`d20,2: 10`" });
    expect(dice.size).toBe(10);
    expect(dice.getText()).toBe("d20,10: 10");
  });

  it("round-trips the number of spaces in alignment spans", () => {
    const saved: number[] = [];
    const spacer = new SpaceWidgetBase({
      originalText: "`   `",
      initialWidth: 45,
      updateInitialWidth: (width) => saved.push(width),
    });
    expect(spacer.size).toBe(3);
    expect(spacer.width).toBe(45);
    expect(spacer.getText("`")).toBe("`   `");
    spacer.updateInitialWidth(60);
    expect(saved).toEqual([60]);
  });
});
