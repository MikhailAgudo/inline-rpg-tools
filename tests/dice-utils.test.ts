import { afterEach, describe, expect, it, vi } from "vitest";
import {
  nrandom,
  nroll,
  nrollDetails,
  random,
  randomFrom,
  roll,
} from "../src/utils/dice";

afterEach(() => vi.restoreAllMocks());

describe("random number helpers", () => {
  it("returns inclusive single-roll values", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    expect(random(3, 7)).toBe(3);
    expect(roll(7)).toBe(1);
  });

  it("repeats a random draw when it matches the excluded value", () => {
    vi.spyOn(Math, "random").mockReturnValueOnce(0.4).mockReturnValueOnce(0.5);
    expect(random(1, 6, 3)).toBe(4);
  });

  it("sums a requested number of inclusive draws", () => {
    vi.spyOn(Math, "random")
      .mockReturnValueOnce(0)
      .mockReturnValueOnce(0.5)
      .mockReturnValueOnce(0.999);

    expect(nrandom(3, 1, 3)).toBe(6);
  });

  it("provides the dice shorthand helpers", () => {
    vi.spyOn(Math, "random").mockReturnValueOnce(0).mockReturnValueOnce(0.999);
    expect(nroll(2, 6)).toBe(7);
  });

  it("returns both the total and each die result", () => {
    vi.spyOn(Math, "random").mockReturnValueOnce(0).mockReturnValueOnce(0.999);
    expect(nrollDetails(2, 1, 6)).toEqual({ sum: 7, rolls: [1, 6] });
  });

  it("rerolls a repeated total and rebuilds the detail list", () => {
    vi.spyOn(Math, "random")
      .mockReturnValueOnce(0)
      .mockReturnValueOnce(0)
      .mockReturnValueOnce(0.5)
      .mockReturnValueOnce(0.5);

    expect(nrollDetails(2, 1, 6, 2)).toEqual({ sum: 8, rolls: [4, 4] });
  });

  it("selects one array member and avoids an excluded member when possible", () => {
    vi.spyOn(Math, "random").mockReturnValueOnce(0).mockReturnValueOnce(0.5);
    expect(randomFrom(["a", "b", "c"], null)).toBe("a");
    expect(randomFrom(["a", "b", "c"], "c")).toBe("b");
  });

  it("handles empty and single-item collections without drawing randomness", () => {
    const randomSpy = vi.spyOn(Math, "random");
    expect(randomFrom([], null)).toBeUndefined();
    expect(randomFrom(["only"], "only")).toBe("only");
    expect(randomSpy).not.toHaveBeenCalled();
  });
});
