import { afterEach, describe, expect, it, vi } from "vitest";
import { DiceWidget, DICE_REGEX } from "../src/inline/widgets";

afterEach(() => vi.restoreAllMocks());

/** Make Math.random produce the given die faces (cycling) for an N-sided die */
const faces = (values: number[], sides: number) => {
  let index = 0;
  vi.spyOn(Math, "random").mockImplementation(
    () => (values[index++ % values.length] - 0.5) / sides,
  );
};

const rollOnce = (text: string) => {
  const dice = new DiceWidget({ markdown: text });
  dice.generateDOM({});
  (dice as any).roll();
  return dice;
};

describe("dice formula syntax", () => {
  it.each([
    "`4d6kh3`",
    "`2d20kl1`",
    "`3d6dl1`",
    "`4d10dh2`",
    "`1d4!`",
    "`1d4!2`",
    "`3d6!`",
    "`3d6sa3`",
    "`3d20sb12`",
    "`d20>10`",
    "`2d6 >= 7`",
    "`d20<-3`",
    "`d20 <= 5`",
    "`2+2d6+1d4+8`",
    "`2 + 2d6 - 1d4 - 8 > 5`",
    "`2d6: hello`",
    "`2d6>=7: 3, 3 (Fail)`",
  ])("recognizes %s", (text) => expect(DICE_REGEX.test(text)).toBe(true));

  it.each(["`2+3`", "`d20>`", "`d6+`", "`5 d6`", "`!5`", "`!clock: 1/6`"])(
    "rejects %s",
    (text) => expect(DICE_REGEX.test(text)).toBe(false),
  );
});

describe("dice modifiers", () => {
  it("keeps the highest dice", () => {
    faces([5, 2, 6, 4], 6);
    const dice = rollOnce("`4d6kh3`");
    expect(dice.rolls).toEqual([5, 6, 4]);
    expect(dice.value).toBe(15);
    expect(dice.toMarkdown("`")).toBe("`4d6kh3: 5, 6, 4 (15)`");
  });

  it("keeps the lowest die", () => {
    faces([15, 3], 20);
    expect(rollOnce("`2d20kl1`").toMarkdown("`")).toBe("`2d20kl1: 3`");
  });

  it("drops the lowest die", () => {
    faces([5, 2, 6], 6);
    expect(rollOnce("`3d6dl1`").toMarkdown("`")).toBe("`3d6dl1: 5, 6 (11)`");
  });

  it("drops the highest dice", () => {
    faces([5, 2, 9, 4], 10);
    expect(rollOnce("`4d10dh2`").toMarkdown("`")).toBe("`4d10dh2: 2, 4 (6)`");
  });

  it("explodes dice and lists each explosion as a die", () => {
    faces([4, 4, 2], 4);
    expect(rollOnce("`1d4!`").toMarkdown("`")).toBe("`1d4!: 4, 4, 2 (10)`");
  });

  it("caps explosions at 100 by default and at the given count", () => {
    faces([4], 4);
    expect(rollOnce("`1d4!`").rolls).toHaveLength(101);
    expect(rollOnce("`1d4!2`").toMarkdown("`")).toBe("`1d4!2: 4, 4, 4 (12)`");
  });

  it("explodes every die independently", () => {
    faces([6, 2, 3, 6, 6, 1], 6);
    expect(rollOnce("`3d6!`").toMarkdown("`")).toBe(
      "`3d6!: 6, 2, 3, 6, 6, 1 (24)`",
    );
  });

  it("counts successes above and below a target", () => {
    faces([5, 2, 4], 6);
    expect(rollOnce("`3d6sa3`").toMarkdown("`")).toBe("`3d6sa3: 1, 0, 1 (2)`");
    faces([5, 12, 14], 20);
    expect(rollOnce("`3d20sb12`").toMarkdown("`")).toBe("`3d20sb12: 1, 0, 0 (1)`");
  });
});

describe("versus comparisons", () => {
  it("saves Pass or Fail alone for a single die, and shows a symbol", () => {
    faces([15], 20);
    const dice = rollOnce("`d20>10`");
    expect(dice.toMarkdown("`")).toBe("`d20>10: Pass`");
    expect(dice.valueEl.innerText).toBe("✓");
    faces([3], 6);
    expect(rollOnce("`d6 <= -3`").toMarkdown("`")).toBe("`d6 <= -3: Fail`");
  });

  it("puts Pass or Fail in parentheses for multiple dice", () => {
    faces([3, 3], 6);
    expect(rollOnce("`2d6 >= 7`").toMarkdown("`")).toBe("`2d6 >= 7: 3, 3 (Fail)`");
    faces([4, 3], 6);
    expect(rollOnce("`2d6<8`").toMarkdown("`")).toBe("`2d6<8: 4, 3 (Pass)`");
  });
});

describe("compound formulas", () => {
  it("lists dice, then modifiers, then the total", () => {
    faces([3, 5, 2], 6);
    expect(rollOnce("`2+2d6+1d4+8`").toMarkdown("`")).toBe(
      "`2+2d6+1d4+8: 3, 5, 2, 2, 8 (20)`",
    );
  });

  it("shows subtracted dice and modifiers as negative numbers", () => {
    faces([3, 5, 2], 6);
    expect(rollOnce("`2d6 - 1d4 - 2 > 3`").toMarkdown("`")).toBe(
      "`2d6 - 1d4 - 2 > 3: 3, 5, -2, -2 (Pass)`",
    );
  });
});

describe("dice display", () => {
  it("shows a saved string result", () => {
    const dice = new DiceWidget({ markdown: "`2d6+5: hello world`" });
    dice.generateDOM({});
    expect(dice.value).toBe("hello world");
    expect(dice.valueEl.innerText).toBe("hello world");
    expect(dice.toMarkdown("`")).toBe("`2d6+5: hello world`");
  });

  it("parses a saved versus result", () => {
    const dice = new DiceWidget({ markdown: "`2d6>=7: 3, 3 (Fail)`" });
    expect(dice.rolls).toEqual([3, 3]);
    expect(dice.value).toBe("Fail");
  });

  it("is blank by default and keeps the configured color", () => {
    const dice = new DiceWidget({ markdown: "`2d6+5,red`" });
    dice.generateDOM({});
    expect(dice.valueEl.innerText).toBe("");
    const path = dice.svgEl.querySelector("path") as SVGElement;
    expect(path.style.fill).toBe("var(--color-red)");
    expect(dice.toMarkdown("`")).toBe("`2d6+5,red`");
  });

  it("does not roll when globally locked", () => {
    const dice = new DiceWidget({ markdown: "`d20`", lockedBySettings: true });
    dice.generateDOM({});
    expect(dice.el.classList.contains("srt-dice-disabled")).toBe(true);
    expect(dice.toMarkdown("`")).toBe("`d20`");
  });
});
