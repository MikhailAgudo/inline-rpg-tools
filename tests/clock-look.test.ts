import { afterEach, describe, expect, it, vi } from "vitest";
import { ClockWidget } from "../src/inline/widgets";

const drawClock = (markdown: string): ClockWidget => {
  const clock = new ClockWidget({ markdown: `\`${markdown}\`` });
  clock.generateDOM({ onChange: vi.fn() });

  return clock;
};

/** The numbers (from 1) of the segments that have this CSS class */
const segmentsWith = (clock: ClockWidget, cssClass: string): number[] =>
  clock.segmentEls.flatMap((segmentEl, index) =>
    segmentEl.classList.contains(cssClass) ? [index + 1] : [],
  );

const pointAt = (clock: ClockWidget, options: MouseEventInit = {}) =>
  clock.btnEl.onmouseenter?.(new MouseEvent("mouseenter", options));

const pointAway = (clock: ClockWidget) =>
  clock.btnEl.onmouseleave?.(new MouseEvent("mouseleave"));

const click = (clock: ClockWidget, options: MouseEventInit = {}) =>
  clock.btnEl.onclick?.(new MouseEvent("click", options));

afterEach(() => {
  vi.restoreAllMocks();

  // Forget the last click, like when the mouse leaves the clock
  pointAway(drawClock("clock: 1/4"));
});

describe("The segments of a clock", () => {
  it.each([1, 2, 3, 4, 6, 8, 12, 16])("draws %i of them", (count) => {
    const clock = drawClock(`clock: 1/${count}`);

    expect(clock.svgEl.children).toHaveLength(count);
    expect(segmentsWith(clock, "active")).toEqual([1]);
  });

  it("draws a clock with one segment as a whole circle", () => {
    expect(drawClock("clock: 0/1").segmentEls[0].tagName).toBe("circle");
  });

  it("keeps every slice inside the clock, also the thinnest ones", () => {
    for (const markdown of ["clock,10: 0/16", "clock: 0/16", "clock: 0/2"]) {
      const clock = drawClock(markdown);
      const radius = clock.size / 2;

      for (const segmentEl of clock.segmentEls) {
        const [tipX, tipY] = (segmentEl.getAttribute("d") ?? "")
          .slice(1)
          .split(" ")
          .map(Number);
        const tipDistance = Math.hypot(tipX - radius, tipY - radius);

        expect(tipDistance).toBeGreaterThan(0);
        expect(tipDistance).toBeLessThan(radius);
      }
    }
  });
});

describe("Pointing at a clock", () => {
  it("marks the next segment, which a click fills", () => {
    const clock = drawClock("clock: 2/6");

    pointAt(clock);
    expect(segmentsWith(clock, "srt-clock-preview")).toEqual([3]);

    pointAway(clock);
    expect(segmentsWith(clock, "srt-clock-preview")).toEqual([]);

    click(clock);
    expect(segmentsWith(clock, "active")).toEqual([1, 2, 3]);
  });

  it("marks the last filled segment while Shift is held", () => {
    const clock = drawClock("clock: 2/6");

    pointAt(clock);
    clock.btnEl.onmousemove?.(new MouseEvent("mousemove", { shiftKey: true }));
    expect(segmentsWith(clock, "srt-clock-preview")).toEqual([2]);

    click(clock, { shiftKey: true });
    expect(segmentsWith(clock, "active")).toEqual([1]);
  });

  it.each([
    ["full", "clock: 6/6", {}],
    ["empty, with Shift", "clock: 0/6", { shiftKey: true }],
    ["locked", "!clock: 2/6", {}],
  ])("marks nothing when the clock is %s", (_name, markdown, options) => {
    const clock = drawClock(markdown);

    pointAt(clock, options);
    expect(segmentsWith(clock, "srt-clock-preview")).toEqual([]);
  });

  it("waits until the mouse has left, after a click", () => {
    click(drawClock("clock: 2/6"));

    // Reading view draws a new clock, which is still under the mouse
    const redrawn = drawClock("clock: 3/6");
    vi.spyOn(document, "elementFromPoint").mockReturnValue(redrawn.btnEl);

    pointAt(redrawn);
    expect(segmentsWith(redrawn, "srt-clock-preview")).toEqual([]);

    pointAway(redrawn);
    pointAt(redrawn);
    expect(segmentsWith(redrawn, "srt-clock-preview")).toEqual([4]);
  });

  it("shows how many segments are filled and how many there are", () => {
    const clock = drawClock("clock: 2/6");
    expect(clock.el.getAttribute("aria-label")).toBe("2 of 6");

    click(clock);
    expect(clock.el.getAttribute("aria-label")).toBe("3 of 6");
  });
});

describe("The size and color of a clock", () => {
  it.each([
    ["clock: 1/6", false],
    ["smclock: 1/6", false],
    ["clock,24: 1/6", false],
    ["lgclock: 1/6", true],
    ["clock,50: 1/6", true],
  ])("%s makes its line taller: %s", (markdown, isTall) => {
    const { classList } = drawClock(markdown).el;

    expect(classList.contains("srt-clock-tall")).toBe(isTall);
  });

  it("sets the color once, for filled and empty segments", () => {
    const red = drawClock("clock,red: 2/5");

    expect(red.el.style.color).toBe("var(--color-red)");
    expect(drawClock("clock: 2/5").el.style.color).toBe("");
  });
});
