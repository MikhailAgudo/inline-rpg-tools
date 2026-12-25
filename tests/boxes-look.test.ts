import { afterEach, describe, expect, it, vi } from "vitest";
import { TrackWidget } from "../src/inline/widgets";

const drawTrack = (markdown: string, markEveryFifth = true): TrackWidget => {
  const track = new TrackWidget({
    markdown: `\`${markdown}\``,
    markEveryFifth,
  });
  track.generateDOM({ onChange: vi.fn() });

  return track;
};

/** The numbers (from 1) of the boxes that have this CSS class */
const boxesWith = (track: TrackWidget, cssClass: string): number[] =>
  track.btnEls.flatMap((boxEl, index) =>
    boxEl.classList.contains(cssClass) ? [index + 1] : [],
  );

const pointAt = (track: TrackWidget, boxNumber: number) =>
  track.btnEls[boxNumber - 1].onmouseenter?.(new MouseEvent("mouseenter"));

const pointAway = (track: TrackWidget, boxNumber: number) =>
  track.btnEls[boxNumber - 1].onmouseleave?.(new MouseEvent("mouseleave"));

const click = (track: TrackWidget, boxNumber: number) =>
  track.btnEls[boxNumber - 1].onclick?.(new MouseEvent("click"));

describe("Boxes in groups of five", () => {
  it("puts every five boxes in a group", () => {
    const groups = Array.from(
      drawTrack("boxes: 3/12").el.querySelectorAll(".srt-track-group"),
    );

    expect(groups.map((group) => group.children.length)).toEqual([5, 5, 2]);
  });

  it("only leaves gaps when the setting is on", () => {
    const hasGaps = (track: TrackWidget) =>
      track.el.classList.contains("srt-track-by-five");

    expect(hasGaps(drawTrack("boxes: 3/12", true))).toBe(true);
    expect(hasGaps(drawTrack("boxes: 3/12", false))).toBe(false);
  });
});

describe("Pointing at a box", () => {
  afterEach(() => {
    // Forget the last click, like when the mouse leaves the box
    pointAway(drawTrack("boxes: 1/1"), 1);
  });

  it.each([
    ["an empty box: the boxes that will be filled", 5, [3, 4, 5]],
    ["a filled box: the boxes that will be emptied", 1, [2]],
    ["the last filled box, which a click empties", 2, [2]],
  ])("marks, for %s", (_name, boxNumber, expected) => {
    const track = drawTrack("boxes: 2/8");

    pointAt(track, boxNumber);
    expect(boxesWith(track, "srt-track-preview")).toEqual(expected);

    pointAway(track, boxNumber);
    expect(boxesWith(track, "srt-track-preview")).toEqual([]);
  });

  it("marks exactly the boxes that the click then changes", () => {
    for (let boxNumber = 1; boxNumber <= 8; boxNumber++) {
      const track = drawTrack("boxes: 4/8");
      const before = boxesWith(track, "active");

      pointAt(track, boxNumber);
      const marked = boxesWith(track, "srt-track-preview");

      click(track, boxNumber);
      const after = boxesWith(track, "active");

      const changed = track.btnEls
        .map((_, index) => index + 1)
        .filter((box) => before.includes(box) !== after.includes(box));

      expect(marked).toEqual(changed);
    }
  });

  it("stops marking boxes after a click, while the mouse is still there", () => {
    const track = drawTrack("boxes: 2/8");

    pointAt(track, 4);
    click(track, 4);

    expect(boxesWith(track, "active")).toEqual([1, 2, 3, 4]);
    expect(boxesWith(track, "srt-track-preview")).toEqual([]);
  });

  it("waits until the mouse has left, when the track is drawn again", () => {
    click(drawTrack("boxes: 2/8"), 4);

    // Reading view draws a new track, with box 4 still under the mouse
    const redrawn = drawTrack("boxes: 4/8");
    vi.spyOn(document, "elementFromPoint").mockReturnValue(redrawn.btnEls[3]);

    pointAt(redrawn, 4);
    expect(boxesWith(redrawn, "srt-track-preview")).toEqual([]);

    pointAway(redrawn, 4);
    pointAt(redrawn, 4);
    expect(boxesWith(redrawn, "srt-track-preview")).toEqual([4]);
  });

  it("marks nothing on a locked track", () => {
    const track = drawTrack("!boxes: 2/8");

    pointAt(track, 5);
    expect(boxesWith(track, "srt-track-preview")).toEqual([]);
  });

  it("shows the number of the box and how many there are", () => {
    const track = drawTrack("circles: 2/8");

    expect(track.btnEls[2].getAttribute("aria-label")).toBe("3 of 8");
  });
});

describe("The color of a track", () => {
  it("is set once, for filled and empty boxes", () => {
    expect(drawTrack("boxes,red: 2/5").el.style.color).toBe("var(--color-red)");
    expect(drawTrack("boxes: 2/5").el.style.color).toBe("");
  });
});
