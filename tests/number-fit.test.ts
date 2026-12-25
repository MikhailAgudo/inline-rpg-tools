/**
 * Numbers have the size of the text around them. Instead of shrinking them,
 * dice are drawn larger to make room for their longest result.
 */

import { describe, expect, it } from "vitest";
import { DiceWidget } from "../src/inline/widgets";
import { diceFormulaRange, parseDiceFormula } from "../src/utils";

const drawDice = (markdown: string): DiceWidget => {
  const dice = new DiceWidget({ markdown: `\`${markdown}\`` });
  dice.generateDOM({});

  return dice;
};

/** Read one of the numbers that the die passes to the stylesheet */
const readVariable = (markdown: string, name: string): number =>
  parseFloat(drawDice(markdown).dieEl.style.getPropertyValue(name));

/** How large (high) the die is drawn, in pixels */
const drawnSize = (markdown: string) => {
  const viewBox = drawDice(markdown).svgEl.getAttribute("viewBox") ?? "";

  return parseFloat(viewBox.split(" ")[3]);
};

/** How much room the die takes up on its line, in pixels */
const drawnWidth = (markdown: string) =>
  readVariable(markdown, "--srt-dice-drawn-width");

/** The largest text size, in pixels, at which the number fits the die */
const numberSize = (markdown: string) =>
  readVariable(markdown, "--srt-dice-number-size");

/** Obsidian's default text size */
const DEFAULT_TEXT_SIZE = 16;

describe("Dice that make room for their numbers", () => {
  it.each([
    "d4",
    "3d4",
    "d10",
    "d20",
    "d100",
    "30d6",
    "20d10",
    "10d20+5",
    "40d4",
    "999d4",
    "d20,26",
    "d10,26",
    "10d10,26",
    "d100,10",
  ])("shows every result of %s at the default text size", (formula) => {
    expect(numberSize(formula)).toBeGreaterThanOrEqual(DEFAULT_TEXT_SIZE);
  });

  it("only enlarges dice whose numbers need it", () => {
    expect(drawnSize("d6")).toBe(32);
    expect(drawnSize("d20")).toBe(32);
    expect(drawnSize("d100")).toBeGreaterThan(32);
    expect(drawnSize("10d20")).toBeGreaterThan(32);
  });

  it("keeps a larger size that already has enough room", () => {
    expect(drawnSize("d100,60")).toBe(60);
  });

  it("keeps the same size whatever the result is", () => {
    expect(drawnSize("d100: 7")).toBe(drawnSize("d100"));
    expect(drawnSize("d100: 100")).toBe(drawnSize("d100"));
  });

  it("makes more room when exploding dice roll unusually high", () => {
    expect(drawnSize("d6!: 104")).toBeGreaterThan(drawnSize("d6!"));
  });

  it("doesn't enlarge checks, which show a symbol", () => {
    expect(drawnSize("10d20 >= 90: Pass")).toBe(32);
  });

  it("doesn't change the size saved in the note", () => {
    expect(drawDice("d100: 42").toMarkdown("`")).toBe("`d100: 42`");
  });
});

describe("Dice without empty space beside them", () => {
  /** The left and right edge of the drawn shape, including its stroke */
  const shapeEdges = (markdown: string) => {
    const path = drawDice(markdown).svgEl.querySelector("path");
    const halfStroke = parseFloat(path?.getAttribute("stroke-width") ?? "") / 2;

    // "M1 2L3 4L5 6Z" → the first number of every corner
    const corners = (path?.getAttribute("d") ?? "").match(/[\d.]+ [\d.]+/g);
    const xs = (corners ?? []).map((corner) => parseFloat(corner));

    return {
      left: Math.min(...xs) - halfStroke,
      right: Math.max(...xs) + halfStroke,
    };
  };

  it.each(["d4", "d6", "d8", "d10", "d12", "d20", "d100", "3d4", "4dF"])(
    "leaves one pixel on both sides of %s",
    (formula) => {
      const { left, right } = shapeEdges(formula);

      expect(left).toBeCloseTo(1, 1);
      expect(right).toBeCloseTo(drawnWidth(formula) - 1, 1);
    },
  );

  it("keeps uneven shapes inside their room, with the number in the middle", () => {
    const { left, right } = shapeEdges("d17");

    expect(left).toBeGreaterThanOrEqual(0.95);
    expect(right).toBeLessThanOrEqual(drawnWidth("d17") - 0.95);
  });

  it("makes a d6 narrower than it is high", () => {
    expect(drawnWidth("d6")).toBeLessThan(drawnSize("d6"));
  });
});

describe("The range of a formula", () => {
  it.each([
    ["d20", 1, 20],
    ["2d6+3", 5, 15],
    ["d20-5", -4, 15],
    ["10-2d4", 2, 8],
    ["4d6kh3", 3, 18],
    ["4d6dl1", 3, 18],
    ["2d20/a", 1, 20],
    ["5d10sa7", 0, 5],
    ["4dF", -4, 4],
    ["d6!", 1, 12],
  ])("%s goes from %i to %i", (text, lowest, highest) => {
    const formula = parseDiceFormula(text);

    expect(formula && diceFormulaRange(formula)).toEqual({ lowest, highest });
  });
});

describe("Dice drawn behind the text", () => {
  it("draws the same die in a back and a front layer", () => {
    const { svgEl, frontSvgEl } = drawDice("d100,red: 100");
    const readShape = (layer: SVGElement) =>
      layer.querySelector("path")?.getAttribute("d");

    expect(svgEl.classList.contains("srt-dice-svg-back")).toBe(true);
    expect(frontSvgEl.classList.contains("srt-dice-svg-front")).toBe(true);

    expect(readShape(svgEl)).toBeTruthy();
    expect(readShape(frontSvgEl)).toBe(readShape(svgEl));
    expect(frontSvgEl.getAttribute("viewBox")).toBe(
      svgEl.getAttribute("viewBox"),
    );
  });

  it("marks dice without a color, whose tips are lighter", () => {
    const isMarked = (markdown: string) =>
      drawDice(markdown).dieEl.classList.contains("srt-dice-uncolored");

    expect(isMarked("d100: 100")).toBe(true);
    expect(isMarked("d100,red: 100")).toBe(false);
  });

  it("puts the number after both layers, so it is painted on top", () => {
    const { dieEl, svgEl, frontSvgEl, valueEl } = drawDice("d20: 14");
    const layers = Array.from(dieEl.querySelectorAll("svg"));
    const isAfter = (first: Node, second: Node) =>
      Boolean(
        first.compareDocumentPosition(second) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      );

    expect(layers).toEqual([svgEl, frontSvgEl]);
    expect(isAfter(frontSvgEl, valueEl)).toBe(true);
  });
});
