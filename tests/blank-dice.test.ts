/**
 * Dice that show no text get the class `srt-dice-blank`. The stylesheet uses
 * it to keep them level with the text and with the other dice on the line.
 */

import { describe, expect, it } from "vitest";
import { DiceWidget } from "../src/inline/widgets";

/** Draw a die from saved markdown, and tell whether it counts as blank */
const isBlank = (markdown: string): boolean => {
  const dice = new DiceWidget({ markdown });
  dice.generateDOM({});

  return dice.valueEl.classList.contains("srt-dice-blank");
};

describe("Blank dice", () => {
  it("marks dice that haven't been rolled yet", () => {
    expect(isBlank("`d20`")).toBe(true);
    expect(isBlank("`2d6+3`")).toBe(true);
    expect(isBlank("`d20 >= 15`")).toBe(true);
    expect(isBlank("`dF`")).toBe(true);
  });

  it("marks a Fudge die that rolled 0, which shows no text", () => {
    expect(isBlank("`dF: 0`")).toBe(true);
  });

  it("doesn't mark dice that show a result", () => {
    expect(isBlank("`d20: 14`")).toBe(false);
    expect(isBlank("`d20 >= 15: Pass`")).toBe(false);
    expect(isBlank("`dF: 1`")).toBe(false);

    // Only Fudge dice leave out the 0
    expect(isBlank("`d20-5: 0`")).toBe(false);
  });
});
