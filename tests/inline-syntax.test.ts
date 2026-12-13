import { describe, expect, it } from "vitest";
import {
  CLOCK_REGEX,
  LIMITED_COUNTER_REGEX,
  COUNTER_REGEX,
  DICE_REGEX,
  TAB_STOP_REGEX,
  TRACK_REGEX,
} from "../src/inline/widgets";

describe("inline element syntax", () => {
  it.each(["`d3`", "`d14`", "`d100`", "`2d6`", "`d20+5`", "`2d6-2`", "`2d20/a`", "`2d20/d`", "`d20,red`", "`d6,#fb464c`", "`4dF`", "`!d20`", "`d20: 14`", "`2d6: 2, 4 (6)`"])(
    "recognizes dice notation %s",
    (text) => expect(DICE_REGEX.test(text)).toBe(true),
  );

  it.each(["`d0`", "`d`", "`d20/a/d`", "d20", "`d20 `", "`2d6``"])(
    "rejects malformed dice notation %s",
    (text) => expect(DICE_REGEX.test(text)).toBe(false),
  );

  it.each(["`0`", "`-2`", "`+3`"])("recognizes counters %s", (text) => {
    expect(COUNTER_REGEX.test(text)).toBe(true);
  });
  it.each(["`1/5`", "`-2/+5`"])("recognizes limited counters %s", (text) => {
    expect(LIMITED_COUNTER_REGEX.test(text)).toBe(true);
  });
  it.each(["`boxes: 1/5`", "`b:1/5`", "`circles: 2/6`", "`smcircle: 0/4`", "`lgboxes,red: 3/8`"])(
    "recognizes progress tracks %s",
    (text) => expect(TRACK_REGEX.test(text)).toBe(true),
  );
  it.each(["`clock: 1/6`", "`c:1/6`", "`smclock: 1/4`", "`lgc,#abc: 8/8`"])(
    "recognizes clocks %s",
    (text) => expect(CLOCK_REGEX.test(text)).toBe(true),
  );
  it("recognizes a code span containing only spaces", () => {
    expect(TAB_STOP_REGEX.test("` `")).toBe(true);
    expect(TAB_STOP_REGEX.test("`  `")).toBe(true);
    expect(TAB_STOP_REGEX.test("``")).toBe(false);
    expect(TAB_STOP_REGEX.test("`x` ")).toBe(false);
  });

  it.each(["`1/5`", "`boxes: 1/5`", "`clock: 1/6`", "`d20`", "` `"])(
    "keeps the different widget syntaxes distinguishable for %s",
    (text) => {
      const matchingKinds = [
        DICE_REGEX,
        COUNTER_REGEX,
        LIMITED_COUNTER_REGEX,
        TRACK_REGEX,
        CLOCK_REGEX,
        TAB_STOP_REGEX,
      ].filter((regex) => regex.test(text));
      expect(matchingKinds).toHaveLength(1);
    },
  );
});
