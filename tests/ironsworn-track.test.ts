import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { INLINE_ELEMENTS } from "../src/inline/registry";
import { IronswornTrackWidget } from "../src/inline/widgets";
import { forgetClick } from "../src/inline/widgets/last-click";

type DrawnTrack = {
  track: IronswornTrackWidget;
  onChange: ReturnType<typeof vi.fn>;
};

const drawTrack = (markdown: string, lockedBySettings = false): DrawnTrack => {
  const onChange = vi.fn();
  const track = new IronswornTrackWidget({
    markdown: `\`${markdown}\``,
    lockedBySettings,
    markEveryFifth: true,
  });

  track.generateDOM({ onChange, onFocus: vi.fn() });
  document.body.append(track.el);

  return { track, onChange };
};

/** The tests don't lay out a page, so say which element is at the mouse */
const putMouseOn = (el: HTMLElement) =>
  vi.spyOn(document, "elementFromPoint").mockReturnValue(el);

type ClickOptions = { shiftKey?: boolean; pointerType?: string };

const click = (
  { track }: DrawnTrack,
  boxNumber: number,
  { shiftKey = false, pointerType = "mouse" }: ClickOptions = {},
) => {
  const boxEl = track.btnEls[boxNumber - 1];
  putMouseOn(boxEl);

  boxEl.dispatchEvent(
    new PointerEvent("pointerdown", { pointerType, bubbles: true }),
  );
  boxEl.dispatchEvent(new MouseEvent("click", { shiftKey, bubbles: true }));
};

const tap = (drawn: DrawnTrack, boxNumber: number) =>
  click(drawn, boxNumber, { pointerType: "touch" });

const pointAt = (
  { track }: DrawnTrack,
  boxNumber: number,
  options: ClickOptions = {},
) =>
  track.btnEls[boxNumber - 1].dispatchEvent(
    new PointerEvent("pointerenter", { pointerType: "mouse", ...options }),
  );

const pointAway = ({ track }: DrawnTrack, boxNumber: number) =>
  track.btnEls[boxNumber - 1].dispatchEvent(
    new PointerEvent("pointerleave", { pointerType: "mouse" }),
  );

/** How many lines will be added or cleared, as shown by the preview */
const previewedTicks = ({ track }: DrawnTrack): number =>
  track.el.querySelectorAll(".srt-ironsworn-tick-preview").length;

const markedTicks = ({ track }: DrawnTrack): number =>
  track.el.querySelectorAll(".srt-ironsworn-tick.active").length;

const fullBoxes = ({ track }: DrawnTrack): number =>
  track.el.querySelectorAll(".srt-track-btn.active").length;

/** An item of the menu that was opened last */
const menuItem = (title: string) => {
  const textOf = (item: any): string => item.title?.textContent ?? item.title;
  const items = (globalThis as any).__lastObsidianMenu.items;

  return items.find((item: any) => textOf(item)?.startsWith(title));
};

const openRankMenu = ({ track }: DrawnTrack) =>
  track.rankEl.onclick?.(new MouseEvent("click") as PointerEvent);

const openMenu = ({ track }: DrawnTrack) =>
  track.el.oncontextmenu?.(new MouseEvent("contextmenu") as PointerEvent);

const choose = (title: string) =>
  menuItem(title).click(new MouseEvent("click"));

/** Longer than quick clicks on the same box are apart */
const waitABit = () => vi.advanceTimersByTime(1500);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-01-01"));
});

afterEach(() => {
  // The next test starts at the same time, so it would seem to come right after
  // the last click of this one
  forgetClick();
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe("The markdown of an Ironsworn track", () => {
  it.each([
    ["dangerous: 8/40", "dangerous: 8/40"],
    ["epic:3/40", "epic: 3/40"],
    ["!formidable: 20/40", "!formidable: 20/40"],
    ["extreme,red,30: 8/40", "extreme,red,30: 8/40"],
    // One number is the progress, because every track is as long
    ["troublesome: 0", "troublesome: 0/40"],
    ["epic: 7", "epic: 7/40"],
    // Not more than fits on the track
    ["epic: 99", "epic: 40/40"],
  ])("reads %s and writes %s", (markdown, expected) => {
    expect(drawTrack(markdown).track.toMarkdown()).toBe(expected);
  });

  it.each(["`dangerous: 8/40`", "`epic: 3`", "`!extreme,#abc|30: 8/40`"])(
    "%s is an Ironsworn track, and nothing else",
    (markdown) => {
      const types = INLINE_ELEMENTS.filter(({ regex }) =>
        regex.test(markdown),
      ).map(({ type }) => type);

      expect(types).toEqual(["ironswornTrack"]);
    },
  );

  it.each(["`epic`", "`dangerous`", "`dangerous: 4/10`", "`deadly: 8/40`"])(
    "leaves other inline code alone: %s",
    (markdown) => {
      expect(INLINE_ELEMENTS.some(({ regex }) => regex.test(markdown))).toBe(
        false,
      );
    },
  );
});

describe("Marking progress", () => {
  it.each([
    ["troublesome", 12],
    ["dangerous", 8],
    ["formidable", 4],
    ["extreme", 2],
    ["epic", 1],
  ])("marks by rank: %s marks %i ticks", (rank, ticks) => {
    const drawn = drawTrack(`${rank}: 0/40`);

    // It doesn't matter which box is clicked, as long as it isn't full
    click(drawn, 9);

    expect(drawn.track.ticks).toBe(ticks);
    expect(markedTicks(drawn)).toBe(ticks);
    expect(drawn.onChange).toHaveBeenCalledOnce();
  });

  it("only draws a box as full when it has all four ticks", () => {
    expect(fullBoxes(drawTrack("epic: 7/40"))).toBe(1);
    expect(fullBoxes(drawTrack("epic: 8/40"))).toBe(2);
  });

  it("stops at ten progress, and then has nothing to save", () => {
    const drawn = drawTrack("troublesome: 36/40");

    click(drawn, 10);
    expect(drawn.track.ticks).toBe(40);

    click(drawn, 10);
    expect(drawn.track.ticks).toBe(40);
    expect(drawn.onChange).toHaveBeenCalledOnce();
  });

  it("keeps marking with quick clicks, also on a box that is full now", () => {
    const drawn = drawTrack("dangerous: 0/40");

    click(drawn, 1);
    click(drawn, 1);

    expect(drawn.track.ticks).toBe(16);
  });

  it("keeps marking when Reading view draws the track again", () => {
    click(drawTrack("dangerous: 0/40"), 1);

    const redrawn = drawTrack("dangerous: 8/40");
    click(redrawn, 1);

    expect(redrawn.track.ticks).toBe(16);
  });
});

describe("Clearing progress", () => {
  it.each([
    [1, 0],
    [2, 4],
    [6, 20],
  ])("a click on full box %i leaves %i ticks", (boxNumber, ticksLeft) => {
    const drawn = drawTrack("extreme: 26/40");

    click(drawn, boxNumber);

    expect(drawn.track.ticks).toBe(ticksLeft);
    expect(markedTicks(drawn)).toBe(ticksLeft);
  });

  it("clears a box that was filled by an earlier click", () => {
    const drawn = drawTrack("dangerous: 0/40");

    click(drawn, 1);
    waitABit();
    click(drawn, 1);

    expect(drawn.track.ticks).toBe(0);
  });

  it("takes one mark back with Shift, wherever the click is", () => {
    const drawn = drawTrack("dangerous: 20/40");

    click(drawn, 1, { shiftKey: true });
    expect(drawn.track.ticks).toBe(12);

    click(drawn, 10, { shiftKey: true });
    click(drawn, 10, { shiftKey: true });
    expect(drawn.track.ticks).toBe(0);
  });
});

describe("Pointing at a box with the mouse", () => {
  it.each([
    ["an empty box: the ticks to add", 8, false, 8],
    ["a full box: the ticks to clear", 2, false, 20],
    ["any box with Shift: the ticks to take back", 8, true, 8],
  ])("marks, for %s", (_name, boxNumber, shiftKey, expected) => {
    const drawn = drawTrack("dangerous: 24/40");

    pointAt(drawn, boxNumber, { shiftKey });
    expect(previewedTicks(drawn)).toBe(expected);

    pointAway(drawn, boxNumber);
    expect(previewedTicks(drawn)).toBe(0);
  });

  it("shows the result of a click first, and the next click after that", () => {
    const drawn = drawTrack("dangerous: 0/40");
    const boxEl = drawn.track.btnEls[0];
    vi.spyOn(boxEl, "matches").mockReturnValue(true);

    pointAt(drawn, 1);
    click(drawn, 1);
    expect(previewedTicks(drawn)).toBe(0);

    // The box is full now, so the next click will clear it
    waitABit();
    expect(previewedTicks(drawn)).toBe(8);
  });
});

describe("Tapping a full box with a finger", () => {
  it("shows what will be cleared first, and clears with the second tap", () => {
    const drawn = drawTrack("dangerous: 24/40");

    tap(drawn, 2);
    expect(drawn.track.ticks).toBe(24);
    expect(previewedTicks(drawn)).toBe(20);
    expect(drawn.onChange).not.toHaveBeenCalled();

    tap(drawn, 2);
    expect(drawn.track.ticks).toBe(4);
    expect(previewedTicks(drawn)).toBe(0);
    expect(drawn.onChange).toHaveBeenCalledOnce();
  });

  it("forgets the first tap after a few seconds", () => {
    const drawn = drawTrack("dangerous: 24/40");

    tap(drawn, 2);
    vi.advanceTimersByTime(5000);
    expect(previewedTicks(drawn)).toBe(0);

    tap(drawn, 2);
    expect(drawn.track.ticks).toBe(24);
  });

  it("forgets the first tap after a tap somewhere else", () => {
    const drawn = drawTrack("dangerous: 24/40");

    tap(drawn, 2);
    document.body.dispatchEvent(
      new PointerEvent("pointerdown", { pointerType: "touch", bubbles: true }),
    );
    expect(previewedTicks(drawn)).toBe(0);

    tap(drawn, 2);
    expect(drawn.track.ticks).toBe(24);
  });

  it("waits for a second tap on the same box", () => {
    const drawn = drawTrack("dangerous: 24/40");

    tap(drawn, 2);
    tap(drawn, 5);

    expect(drawn.track.ticks).toBe(24);
    expect(previewedTicks(drawn)).toBe(8);
  });

  it("marks with one tap, and with every quick tap after it", () => {
    const drawn = drawTrack("dangerous: 0/40");

    tap(drawn, 1);
    expect(drawn.track.ticks).toBe(8);

    tap(drawn, 1);
    expect(drawn.track.ticks).toBe(16);
  });
});

describe("The rank", () => {
  it("is shown after the boxes", () => {
    const { track } = drawTrack("dangerous: 8/40");

    expect(track.el.lastElementChild).toBe(track.rankEl);
    expect(track.rankEl.textContent).toBe("Dangerous");
  });

  it("can be changed by clicking it, and keeps the progress", () => {
    const drawn = drawTrack("dangerous: 16/40");

    openRankMenu(drawn);
    expect(menuItem("Dangerous").checked).toBe(true);
    choose("Epic");

    expect(drawn.track.toMarkdown()).toBe("epic: 16/40");
    expect(drawn.track.rankEl.textContent).toBe("Epic");
    expect(drawn.onChange).toHaveBeenCalledOnce();
  });

  it("says in its menu how much each rank marks", () => {
    openRankMenu(drawTrack("dangerous: 16/40"));

    expect(menuItem("Troublesome").title.textContent).toBe(
      "Troublesome 3 progress",
    );
    expect(menuItem("Epic").title.textContent).toBe("Epic 1 tick");
  });

  it("has a menu that clears the track, whatever is marked", () => {
    const drawn = drawTrack("epic: 3/40");

    openRankMenu(drawn);
    choose("Clear track");

    expect(drawn.track.ticks).toBe(0);
  });
});

describe("The right-click menu", () => {
  it("marks, takes back, and changes single ticks", () => {
    const drawn = drawTrack("dangerous: 16/40");
    openMenu(drawn);

    choose("Mark 2 progress");
    expect(drawn.track.ticks).toBe(24);

    choose("Take back 2 progress");
    choose("Add 1 tick");
    expect(drawn.track.ticks).toBe(17);

    choose("Remove 1 tick");
    expect(drawn.track.ticks).toBe(16);
  });

  it("doesn't offer single ticks twice on an epic track", () => {
    openMenu(drawTrack("epic: 16/40"));

    expect(menuItem("Mark 1 tick")).toBeDefined();
    expect(menuItem("Add 1 tick")).toBeUndefined();
  });
});

describe("A locked Ironsworn track", () => {
  it.each([
    ["in the markdown", "!dangerous: 16/40", false],
    ["by the settings", "dangerous: 16/40", true],
  ])("can't be changed when locked %s", (_name, markdown, bySettings) => {
    const drawn = drawTrack(markdown, bySettings);

    pointAt(drawn, 8);
    expect(previewedTicks(drawn)).toBe(0);

    click(drawn, 8);
    click(drawn, 1);
    tap(drawn, 1);
    openRankMenu(drawn);

    expect((globalThis as any).__lastObsidianMenu).toBeUndefined();
    expect(drawn.track.toMarkdown()).toBe(markdown);
    expect(drawn.onChange).not.toHaveBeenCalled();
    expect(previewedTicks(drawn)).toBe(0);
  });
});
