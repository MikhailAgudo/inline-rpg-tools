/**
 * A check against a target number (`d20 >= 15`) shows ✓ for Pass and ✗ for
 * Fail on the die, while the note keeps the words "Pass" and "Fail".
 */

import { describe, expect, it } from "vitest";
import { DiceWidget } from "../src/inline/widgets";

/** A dice widget drawn from saved markdown, without rolling it */
const drawDice = (markdown: string) => {
  const dice = new DiceWidget({ markdown });
  dice.generateDOM({});
  return dice;
};

describe("Pass and Fail symbols", () => {
  it("shows a check mark for Pass", () => {
    const dice = drawDice("`d20 >= 15: Pass`");

    expect(dice.valueEl.textContent).toBe("✓");
    expect(dice.valueEl.classList.contains("srt-dice-pass")).toBe(true);
    expect(dice.valueEl.classList.contains("srt-dice-fail")).toBe(false);
  });

  it("shows a cross for Fail", () => {
    const dice = drawDice("`d20 >= 15: Fail`");

    expect(dice.valueEl.textContent).toBe("✗");
    expect(dice.valueEl.classList.contains("srt-dice-fail")).toBe(true);
    expect(dice.valueEl.classList.contains("srt-dice-pass")).toBe(false);
  });

  it("keeps the words Pass and Fail in the note", () => {
    expect(drawDice("`d20 >= 15: Pass`").toMarkdown("`")).toBe(
      "`d20 >= 15: Pass`",
    );

    expect(drawDice("`4d6kh3 >= 12: 6, 5, 4 (Fail)`").toMarkdown("`")).toBe(
      "`4d6kh3 >= 12: 6, 5, 4 (Fail)`",
    );
  });

  it("spells out the result in the tooltip", () => {
    // One die: the formula and the word
    expect(drawDice("`d20 >= 15: Pass`").el.getAttribute("aria-label")).toBe(
      "d20 >= 15: Pass",
    );

    // Several dice: every roll, then the word
    const severalDice = drawDice("`4d6kh3 >= 12: 6, 5, 4 (Fail)`");
    expect(severalDice.valueEl.textContent).toBe("✗");
    expect(severalDice.el.getAttribute("aria-label")).toBe("6, 5, 4 (Fail)");
  });

  it("still shows numbers for ordinary rolls", () => {
    const dice = drawDice("`d20: 14`");

    expect(dice.valueEl.textContent).toBe("14");
    expect(dice.valueEl.classList.contains("srt-dice-pass")).toBe(false);
    expect(dice.valueEl.classList.contains("srt-dice-fail")).toBe(false);
    expect(dice.el.getAttribute("aria-label")).toBe("d20");
  });
});
