import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { INLINE_ELEMENTS } from "../src/inline/registry";
import { DrawWidget } from "../src/inline/widgets";
import {
  createFullSet,
  describeItems,
  drawItems,
  DrawKind,
  remainingItems,
} from "../src/utils";

type Drawn = { draw: DrawWidget; onChange: ReturnType<typeof vi.fn> };

const show = (markdown: string, lockedBySettings = false): Drawn => {
  const onChange = vi.fn();
  const draw = new DrawWidget({
    markdown: `\`${markdown}\``,
    lockedBySettings,
  });

  draw.generateDOM({ onChange, onFocus: vi.fn() });
  document.body.append(draw.el);

  return { draw, onChange };
};

/** Click the first card, and wait until the animation is over */
const click = ({ draw }: Drawn) => {
  draw.itemEls[0].dispatchEvent(new MouseEvent("click", { bubbles: true }));
  vi.advanceTimersByTime(1000);
};

const tooltip = ({ draw }: Drawn) => draw.el.getAttribute("aria-label");

/** The texts on one card or tile: its rank, or the numbers on a domino */
const textsOn = ({ draw }: Drawn, index: number): string[] =>
  [...draw.itemEls[index].querySelectorAll("text")].map(
    (textEl) => textEl.textContent ?? "",
  );

const count = ({ draw }: Drawn, selector: string): number =>
  draw.el.querySelectorAll(selector).length;

const titleOf = (item: any): string => item.title?.textContent ?? item.title;

const menuItem = (title: string, menu?: any) =>
  (menu ?? (globalThis as any).__lastObsidianMenu).items.find(
    (item: any) => item !== "separator" && titleOf(item).startsWith(title),
  );

const openMenu = ({ draw }: Drawn) =>
  draw.el.oncontextmenu?.(new MouseEvent("contextmenu") as PointerEvent);

const choose = (drawn: Drawn, title: string) => {
  openMenu(drawn);
  menuItem(title).click(new MouseEvent("click"));
};

/** 5-3 and 3-5 are the same tile. Cards stay as they are. */
const sameWayAround = (item: string): string => {
  const [left, right] = item.split("-").map(Number);

  return right < left ? `${right}-${left}` : item;
};

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe("A full set", () => {
  it.each([
    ["cards", 52, 52],
    ["cards", 54, 54],
    ["dominoes", 6, 28],
    ["dominoes", 9, 55],
    ["dominoes", 12, 91],
  ])("of %s (%i) has %i different ones", (kind, set, size) => {
    const items = createFullSet(kind as DrawKind, set);

    expect(items).toHaveLength(size);
    expect(new Set(items.map(sameWayAround)).size).toBe(size);
  });

  it.each([
    ["cards", 54],
    ["dominoes", 6],
  ])("of %s is drawn without repeats, until it is empty", (kind, set) => {
    const fullSet = createFullSet(kind as DrawKind, set);
    const drawn = drawItems(kind as DrawKind, fullSet, 999);

    expect(drawn.map(sameWayAround).sort()).toEqual(
      fullSet.map(sameWayAround).sort(),
    );
  });

  it("gives every card the same chance", () => {
    const fullSet = createFullSet("cards", 52);
    const timesDrawn = new Map<string, number>();

    for (let round = 0; round < 20800; round++) {
      const [card] = drawItems("cards", fullSet, 1);
      timesDrawn.set(card, (timesDrawn.get(card) ?? 0) + 1);
    }

    // About 400 times each. 120 more or less is 6 standard deviations.
    expect(timesDrawn.size).toBe(52);
    for (const times of timesDrawn.values()) {
      expect(Math.abs(times - 400)).toBeLessThan(120);
    }
  });

  it("no longer has what was drawn, whichever way around", () => {
    expect(remainingItems("cards", 52, ["K♥", "7♠"])).toHaveLength(50);

    const tiles = remainingItems("dominoes", 6, ["5-3", "2-2"]);
    expect(tiles).toHaveLength(26);
    expect(tiles).not.toContain("3-5");
  });
});

describe("The markdown of a draw", () => {
  it.each([
    ["dC", "dC"],
    ["3dC", "3dC"],
    ["3dC: K♥, 7♠, 10♦", "3dC: K♥, 7♠, 10♦"],
    ["2dC54: Red Joker, 4♣", "2dC54: Red Joker, 4♣"],
    ["dC,blue,56: A♠", "dC,blue,56: A♠"],
    ["!dC|red: A♠", "!dC,red: A♠"],
    ["dD: 3-5", "dD: 3-5"],
    ["2dD9: 9-0, 4-4", "2dD9: 9-0, 4-4"],
    ["dD12: 11-12", "dD12: 11-12"],

    // Typed by hand
    ["2dC: kh,10s", "2dC: K♥, 10♠"],
    ["dC = QD", "dC: Q♦"],
    ["dC: A♥\uFE0F", "dC: A♥"],
    ["dC54: Joker", "dC54: Black Joker"],

    // The usual sets don't need a number
    ["dC52: 2♣", "dC: 2♣"],
    ["2dD6", "2dD"],

    // More than there are in the set
    ["99dC", "52dC"],
    ["100dD", "28dD"],

    // The rank on a card can't get smaller than the text around it
    ["dC,10", "dC"],
  ])("reads %s and writes %s", (markdown, expected) => {
    expect(show(markdown).draw.toMarkdown()).toBe(expected);
  });

  it.each([
    ["dC", "draw"],
    ["!3dC54,red: K♥, 7♠, Red Joker", "draw"],
    ["2dD12: 0-0, 11-3", "draw"],
    ["d20", "dice"],
    ["4dF", "dice"],
    ["c: 4", "clock"],
  ])("%s is only a %s", (markdown, type) => {
    const types = INLINE_ELEMENTS.filter(({ regex }) =>
      regex.test(`\`${markdown}\``),
    ).map((definition) => definition.type);

    expect(types).toEqual([type]);
  });

  it.each([
    "dc",
    "dd",
    "dC: hello",
    "dC: 11♥",
    "dC: 3-5",
    "dD: K♥",
    "dD: 13-1",
    "dC40",
    "dD7",
    "0dC",
    "dC + 2",
    "dCard",
  ])("leaves %s as ordinary inline code", (markdown) => {
    const isElement = INLINE_ELEMENTS.some(({ regex }) =>
      regex.test(`\`${markdown}\``),
    );

    expect(isElement).toBe(false);
  });
});

describe("Clicking a card", () => {
  it("draws all of them and saves once", () => {
    const drawn = show("5dC54");
    click(drawn);

    expect(drawn.onChange).toHaveBeenCalledTimes(1);
    expect(new Set(drawn.draw.drawnItems).size).toBe(5);
    expect(drawn.draw.itemEls).toHaveLength(5);
    expect(drawn.draw.toMarkdown()).toBe(
      `5dC54: ${drawn.draw.drawnItems.join(", ")}`,
    );
  });

  it("ignores more clicks until the draw is finished", () => {
    const drawn = show("dD");
    const [tileEl] = drawn.draw.itemEls;

    tileEl.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    tileEl.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    openMenu(drawn);
    vi.advanceTimersByTime(1000);

    expect(drawn.onChange).toHaveBeenCalledTimes(1);
    expect((globalThis as any).__lastObsidianMenu).toBeUndefined();
  });

  it("goes back to the number in the formula", () => {
    const drawn = show("3dC: K♥, 7♠");
    expect(drawn.draw.itemEls).toHaveLength(2);

    click(drawn);
    expect(drawn.draw.itemEls).toHaveLength(3);
  });

  it.each([
    ["!dC: K♥", false],
    ["dC: K♥", true],
  ])("does nothing when locked: %s", (markdown, lockedBySettings) => {
    const drawn = show(markdown, lockedBySettings);
    click(drawn);

    expect(drawn.onChange).not.toHaveBeenCalled();
    expect(drawn.draw.drawnItems).toEqual(["K♥"]);
    expect(drawn.draw.el.classList.contains("srt-draw-disabled")).toBe(true);
  });
});

describe("The menu", () => {
  it("draws one more, keeps what is there, and keeps adding", () => {
    const drawn = show("2dC: K♥, 7♠");
    choose(drawn, "Draw one more");
    vi.advanceTimersByTime(1000);

    const [first, second, third] = drawn.draw.drawnItems;
    expect([first, second]).toEqual(["K♥", "7♠"]);
    expect(["K♥", "7♠"]).not.toContain(third);
    expect(drawn.draw.toMarkdown()).toBe(`2dC+: K♥, 7♠, ${third}`);

    // Three cards, and the light place for the next one
    expect(drawn.draw.itemEls).toHaveLength(4);
    expect(drawn.onChange).toHaveBeenCalledTimes(1);
  });

  it("has no more to draw when the whole set is there", () => {
    const allTiles = createFullSet("dominoes", 6).join(", ");
    openMenu(show(`28dD: ${allTiles}`));

    expect(menuItem("Draw one more").disabled).toBe(true);
  });

  it("turns everything face down", () => {
    const drawn = show("2dD: 3-5, 0-0");
    choose(drawn, "Turn face down");

    expect(drawn.draw.toMarkdown()).toBe("2dD");
    expect(drawn.draw.itemEls).toHaveLength(2);
    expect(count(drawn, "circle")).toBe(0);

    openMenu(drawn);
    expect(menuItem("Draw").title).toBe("Draw");
    expect(menuItem("Draw one more").disabled).toBe(true);
    expect(menuItem("Turn face down").disabled).toBe(true);
  });

  it("adds and removes the jokers, and keeps the cards", () => {
    const drawn = show("dC: K♥");

    choose(drawn, "With jokers");
    expect(drawn.draw.toMarkdown()).toBe("dC54: K♥");

    openMenu(drawn);
    expect(menuItem("With jokers").checked).toBe(true);

    choose(drawn, "With jokers");
    expect(drawn.draw.toMarkdown()).toBe("dC: K♥");
  });

  it("changes the domino set, and keeps the tiles", () => {
    const drawn = show("dD: 3-5");
    openMenu(drawn);

    const { submenu } = menuItem("Set");
    expect(menuItem("Double six", submenu).checked).toBe(true);
    menuItem("Double twelve", submenu).click(new MouseEvent("click"));

    expect(drawn.draw.toMarkdown()).toBe("dD12: 3-5");
    expect(textsOn(drawn, 0)).toEqual(["3", "5"]);
  });

  it.each([
    ["dC: K♥", "dC,56: K♥"],
    ["dD: 3-5", "dD,42: 3-5"],
  ])("makes %s large, and normal again", (markdown, large) => {
    const drawn = show(markdown);

    choose(drawn, "Large");
    expect(drawn.draw.toMarkdown()).toBe(large);
    expect(drawn.draw.needsRedraw).toBe(true);

    const largeDraw = show(large);
    expect(largeDraw.draw.el.classList.contains("srt-draw-tall")).toBe(true);

    choose(largeDraw, "Large");
    expect(largeDraw.draw.toMarkdown()).toBe(markdown);
  });

  it("only allows changes to the look while locked", () => {
    openMenu(show("!dD: 3-5"));

    for (const title of ["Draw again", "Draw one more", "Turn face down"]) {
      expect(menuItem(title).disabled).toBe(true);
    }
    for (const setItem of menuItem("Set").submenu.items) {
      expect(setItem.disabled).toBe(true);
    }
    expect(menuItem("Large").disabled).toBe(false);
  });
});

describe("The pictures", () => {
  it("shows the rank and the suit", () => {
    const drawn = show("2dC: K♥, 10♠");

    expect(textsOn(drawn, 0)).toEqual(["K"]);
    expect(textsOn(drawn, 1)).toEqual(["10"]);
    expect(count(drawn, "path")).toBe(2);
  });

  it("makes hearts, diamonds and the red joker red, unless a color is set", () => {
    const redOnes = ({ draw }: Drawn) =>
      draw.itemEls.map((itemEl) => itemEl.classList.contains("srt-draw-red"));

    const cards = "K♥, 7♠, 10♦, 4♣, Red Joker, Black Joker";
    expect(redOnes(show(`6dC54: ${cards}`))).toEqual([
      true,
      false,
      true,
      false,
      true,
      false,
    ]);

    const blue = show(`6dC54,blue: ${cards}`);
    expect(redOnes(blue)).not.toContain(true);
    expect(blue.draw.el.style.color).toBe("var(--color-blue)");
  });

  it.each([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])("draws %i dots", (dots) => {
    const drawn = show(`dD9: ${dots}-0`);

    expect(count(drawn, "circle")).toBe(dots);
    expect(textsOn(drawn, 0)).toEqual([]);
  });

  it("shows numbers on double-twelve tiles", () => {
    expect(textsOn(show("dD12: 11-3"), 0)).toEqual(["11", "3"]);
  });

  it("shows the difference between a blank tile and the back of one", () => {
    const blank = show("dD: 0-0");
    const back = show("dD");

    // The line in the middle, or the frame
    expect(count(blank, "path.srt-draw-line")).toBe(1);
    expect(count(blank, "rect.srt-draw-line")).toBe(0);
    expect(count(back, "path.srt-draw-line")).toBe(0);
    expect(count(back, "rect.srt-draw-line")).toBe(1);
  });

  it.each([
    ["dC: 9♦", "34"],
    ["dC,40: 9♦", `${(34 / 22) * 40}`],
    ["dC,56: 9♦", "40"],
    ["dC,112: 9♦", "80"],
  ])("draws %s this wide: %s", (markdown, width) => {
    const svgEl = show(markdown).draw.el.querySelector("svg");

    expect(svgEl?.getAttribute("width")).toBe(width);
  });
});

describe("The tooltip", () => {
  it.each([
    ["3dC54", "3dC54"],
    ["2dC: A♥, 7♠", "Ace of hearts, 7 of spades"],
    ["dC54: Red Joker", "Red Joker"],
    ["2dD: 3-5, 0-2", "3-5, 0-2 (10 in total)"],
  ])("of %s is %s", (markdown, expected) => {
    expect(tooltip(show(markdown))).toBe(expected);
  });

  it("names every picture card", () => {
    expect(describeItems("cards", ["J♣", "Q♦", "K♠"])).toBe(
      "Jack of clubs, Queen of diamonds, King of spades",
    );
  });
});
