import { TFile } from "obsidian";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createReadingViewPostProcessor } from "../src/inline/read";
import { INLINE_ELEMENTS } from "../src/inline/registry";
import {
  createDiceWidget,
  DiceRowWidget,
  DiceWidget,
  DrawWidget,
  InteractiveWidget,
} from "../src/inline/widgets";
import {
  createFullSet,
  joinDiceResults,
  replaceInFile,
  splitDiceResults,
} from "../src/utils";

type Shown<Widget extends InteractiveWidget> = {
  widget: Widget;
  onChange: ReturnType<typeof vi.fn>;
};

const show = <Widget extends InteractiveWidget>(
  widget: Widget,
): Shown<Widget> => {
  const onChange = vi.fn();

  widget.generateDOM({ onChange, onFocus: vi.fn() });
  document.body.append(widget.el);

  return { widget, onChange };
};

const showRow = (markdown: string, lockedBySettings = false) =>
  show(
    createDiceWidget({
      markdown: `\`${markdown}\``,
      lockedBySettings,
    }) as DiceRowWidget,
  );

const showDie = (markdown: string) =>
  show(createDiceWidget({ markdown: `\`${markdown}\`` }) as DiceWidget);

const showCards = (markdown: string, lockedBySettings = false) =>
  show(new DrawWidget({ markdown: `\`${markdown}\``, lockedBySettings }));

/** Every button in a widget: one for each die or card, and the light one */
const buttonsOf = ({ widget }: Shown<InteractiveWidget>) => [
  ...widget.el.querySelectorAll("button"),
];

const press = (
  shown: Shown<InteractiveWidget>,
  index = 0,
  options: MouseEventInit = {},
) =>
  buttonsOf(shown)[index].dispatchEvent(
    new MouseEvent("click", { bubbles: true, ...options }),
  );

const wait = () => vi.advanceTimersByTime(1000);

/** Click a die or card, and wait until the animation is over */
const click = (
  shown: Shown<InteractiveWidget>,
  index = 0,
  options: MouseEventInit = {},
) => {
  press(shown, index, options);
  wait();
};

const openMenu = (shown: Shown<InteractiveWidget>, index = 0) =>
  buttonsOf(shown)[index].dispatchEvent(
    new MouseEvent("contextmenu", { bubbles: true }),
  );

const menuItem = (title: string) =>
  (globalThis as any).__lastObsidianMenu?.items.find(
    (item: any) => item !== "separator" && item.title === title,
  );

const choose = (shown: Shown<InteractiveWidget>, title: string, index = 0) => {
  openMenu(shown, index);
  menuItem(title).click(new MouseEvent("click"));
  wait();
};

const markdownOf = ({ widget }: Shown<InteractiveWidget>) =>
  widget.toMarkdown();

const lightOnes = ({ widget }: Shown<InteractiveWidget>) =>
  widget.el.querySelectorAll(".srt-dice-next, .srt-draw-next").length;

const totalOf = ({ widget }: Shown<InteractiveWidget>) =>
  widget.el.querySelector(".srt-dice-total")?.textContent;

const tooltipsOf = ({ widget }: Shown<DiceRowWidget>) =>
  widget.dice.map((die) => die.el.getAttribute("aria-label"));

/** 5-3 and 3-5 are the same tile */
const sameWayAround = (tile: string) => tile.split("-").sort().join("-");

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe("The markdown of a row", () => {
  it.each([
    ["d6+", "d6+"],
    ["d6+: 4, 2, 6", "d6+: 4, 2, 6"],
    ["d20+5+: 13, 5 (18); 2, 5 (7)", "d20+5+: 13, 5 (18); 2, 5 (7)"],
    ["4d6kh3+: 6, 4, 3 (13)", "4d6kh3+: 6, 4, 3 (13)"],
    ["d6!+: 4; 6, 3 (9)", "d6!+: 4; 6, 3 (9)"],
    ["d20 >= 15+: Pass, Fail", "d20 >= 15+: Pass, Fail"],
    ["4dF+: -2, 1", "4dF+: -2, 1"],
    ["!d6+,red,40,show,total: 4, 2", "!d6+,red,40,show,total: 4, 2"],

    // Typed by hand, and from older versions
    ["d6+:4,2", null],
    ["d6+|red = 4,2 , 6", "d6+,red: 4, 2, 6"],
    ["lgd6+: 4", "d6+,44: 4"],
  ])("reads the dice %s and writes %s", (markdown, expected) => {
    const dice = INLINE_ELEMENTS.find(({ type }) => type === "dice")!;
    expect(dice.regex.test(`\`${markdown}\``)).toBe(expected !== null);

    if (expected !== null) {
      const row = showRow(markdown);
      expect(row.widget).toBeInstanceOf(DiceRowWidget);
      expect(markdownOf(row)).toBe(expected);
    }
  });

  it.each([
    ["dC+", "dC+"],
    ["2dC+: K♥, 7♠, 10♦", "2dC+: K♥, 7♠, 10♦"],
    ["!dC54+,blue,56: Red Joker", "!dC54+,blue,56: Red Joker"],
    ["dD9+: 9-0", "dD9+: 9-0"],
    ["99dC+", "52dC+"],
  ])("reads the cards %s and writes %s", (markdown, expected) => {
    expect(markdownOf(showCards(markdown))).toBe(expected);
  });

  it.each(["d6+", "d20+5+: 9, 5 (14)", "dC+: K♥", "2dD9+"])(
    "%s is only one kind of element",
    (markdown) => {
      const matches = INLINE_ELEMENTS.filter(({ regex }) =>
        regex.test(`\`${markdown}\``),
      );

      expect(matches).toHaveLength(1);
    },
  );

  it("is a single die without the plus", () => {
    expect(showDie("d20+5: 9, 5 (14)").widget).toBeInstanceOf(DiceWidget);
  });

  it.each([
    [["4", "2"], "4, 2"],
    [["6, 4 (10)", "5, 5 (10)"], "6, 4 (10); 5, 5 (10)"],
    [["4", "6, 3 (9)"], "4; 6, 3 (9)"],
    [["6, 3 (9)"], "6, 3 (9)"],
    [["Critical!", "3"], "Critical!, 3"],
    [[], ""],
  ])("saves the results %j as %s, and reads them again", (results, text) => {
    expect(joinDiceResults(results)).toBe(text);
    expect(splitDiceResults(text)).toEqual(results);
  });
});

describe("Clicking a row of dice", () => {
  it("adds a die, keeps the others, and saves once", () => {
    const row = showRow("d6+: 4, 2");
    click(row);

    expect(row.widget.dice).toHaveLength(3);
    expect(markdownOf(row)).toMatch(/^d6\+: 4, 2, [1-6]$/);
    expect(row.onChange).toHaveBeenCalledTimes(1);

    // The light die was rolled, and there is a new one behind it
    expect(buttonsOf(row)).toHaveLength(4);
    expect(lightOnes(row)).toBe(1);
    expect(row.widget.el.lastElementChild).toBe(row.widget.nextDie.el);
  });

  it("counts every quick click, and saves when all dice lie still", () => {
    const row = showRow("d6+");

    for (let clicks = 0; clicks < 5; clicks++) {
      press(row);
      vi.advanceTimersByTime(100);
    }

    expect(row.onChange).not.toHaveBeenCalled();
    expect(row.widget.dice).toHaveLength(5);

    wait();
    expect(row.onChange).toHaveBeenCalledTimes(1);
    expect(markdownOf(row)).toMatch(/^d6\+: [1-6](, [1-6]){4}$/);
  });

  it("only rolls the new die", () => {
    const row = showRow("d6+: 4, 2, 6");
    const facesOf = () =>
      row.widget.dice.slice(0, 3).map((die) => die.valueEl.textContent);

    press(row, 1);
    for (let time = 0; time < 400; time += 20) {
      vi.advanceTimersByTime(20);
      expect(facesOf()).toEqual(["4", "2", "6"]);
    }
  });

  it("rolls the whole formula each time", () => {
    const row = showRow("4d6kh3+: 6, 4, 3 (13)");
    click(row);

    expect(markdownOf(row)).toMatch(
      /^4d6kh3\+: 6, 4, 3 \(13\); \d, \d, \d \(\d+\)$/,
    );
  });

  it.each([1, 2, 3, 4, 5, 6])("can roll a %i", (face) => {
    vi.spyOn(Math, "random").mockReturnValue((face - 1) / 6 + 0.01);
    const row = showRow("d6+");
    click(row);

    expect(markdownOf(row)).toBe(`d6+: ${face}`);
  });

  it("takes the last die back with Shift", () => {
    const row = showRow("d6+: 4, 2, 6");
    click(row, 0, { shiftKey: true });

    expect(markdownOf(row)).toBe("d6+: 4, 2");
    expect(row.onChange).toHaveBeenCalledTimes(1);
    expect(buttonsOf(row)).toHaveLength(3);
  });

  it("takes a die back that is still rolling", () => {
    const row = showRow("d6+: 4");
    press(row);
    vi.advanceTimersByTime(100);
    press(row, 0, { shiftKey: true });
    wait();

    expect(markdownOf(row)).toBe("d6+: 4");
    expect(buttonsOf(row)).toHaveLength(2);
    expect(row.onChange).toHaveBeenCalledTimes(1);
  });

  it("has nothing to take back when it is empty", () => {
    const row = showRow("d6+");
    click(row, 0, { shiftKey: true });

    expect(markdownOf(row)).toBe("d6+");
    expect(row.onChange).not.toHaveBeenCalled();
  });

  it.each([
    ["!d6+: 4, 2", false],
    ["d6+: 4, 2", true],
  ])("does nothing when locked: %s", (markdown, lockedBySettings) => {
    const row = showRow(markdown, lockedBySettings);
    click(row);
    click(row, 0, { shiftKey: true });

    expect(markdownOf(row)).toBe(markdown);
    expect(row.onChange).not.toHaveBeenCalled();
    expect(lightOnes(row)).toBe(0);
    expect(buttonsOf(row)).toHaveLength(2);
  });

  it("still shows a die when it is locked and empty", () => {
    const row = showRow("!d6+");

    expect(buttonsOf(row)).toHaveLength(1);
    expect(lightOnes(row)).toBe(0);
  });
});

describe("The menu of a row of dice", () => {
  it("rolls only the clicked die again", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const row = showRow("d6+: 1, 1, 1");
    choose(row, "Roll this one again", 1);

    expect(markdownOf(row)).toBe("d6+: 1, 4, 1");
    expect(row.onChange).toHaveBeenCalledTimes(1);
  });

  it("removes only the clicked die", () => {
    const row = showRow("d6+: 1, 2, 3");
    choose(row, "Remove this one", 1);

    expect(markdownOf(row)).toBe("d6+: 1, 3");
  });

  it("removes the last die from the menu of the light one", () => {
    const row = showRow("d6+: 1, 2, 3");
    choose(row, "Remove the last one", 3);

    expect(markdownOf(row)).toBe("d6+: 1, 2");
  });

  it("starts over", () => {
    const row = showRow("d6+,red: 1, 2, 3");
    choose(row, "Start over");

    expect(markdownOf(row)).toBe("d6+,red");
    expect(buttonsOf(row)).toHaveLength(1);
    expect(lightOnes(row)).toBe(1);

    openMenu(row);
    expect(menuItem("Roll")).toBeDefined();
    expect(menuItem("Start over").disabled).toBe(true);
    expect(menuItem("Remove the last one").disabled).toBe(true);
  });

  it("waits for the dice to finish", () => {
    const row = showRow("d6+: 1");
    press(row);
    openMenu(row);

    expect((globalThis as any).__lastObsidianMenu).toBeUndefined();
  });

  it.each([
    ["Show total", "d6+,total: 1, 2"],
    ["Show dice", "d6+,show: 1, 2"],
    ["Lock", "!d6+: 1, 2"],
  ])("%s writes %s and draws the row again", (title, expected) => {
    const row = showRow("d6+: 1, 2");
    choose(row, title);

    expect(markdownOf(row)).toBe(expected);
    expect(row.widget.needsRedraw).toBe(true);
  });

  it("turns back into a single die when there is one result at most", () => {
    const row = showRow("d6+,total: 5");
    choose(row, "Keep adding");
    expect(markdownOf(row)).toBe("d6: 5");

    openMenu(showRow("d6+: 5, 2"));
    expect(menuItem("Keep adding").disabled).toBe(true);
  });

  it("only allows changes to the look while locked", () => {
    openMenu(showRow("!d6+: 1, 2"));

    for (const title of [
      "Roll one more",
      "Roll this one again",
      "Remove this one",
      "Start over",
      "Keep adding",
    ]) {
      expect(menuItem(title).disabled).toBe(true);
    }
    expect(menuItem("Show total").disabled).toBe(false);
  });
});

describe("The total and the tooltips", () => {
  it("adds up the dice", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const row = showRow("d6+,total: 5, 3");
    expect(totalOf(row)).toBe(" = 8");

    press(row);
    vi.advanceTimersByTime(100);
    expect(totalOf(row)).toBe(" = 8");

    wait();
    expect(totalOf(row)).toBe(" = 12");
  });

  it("shows no total without dice, or for checks", () => {
    expect(totalOf(showRow("d6+,total"))).toBe("");
    expect(totalOf(showRow("d6 > 3+,total: Pass"))).toBeUndefined();

    openMenu(showRow("d6 > 3+: Pass"));
    expect(menuItem("Show total")).toBeUndefined();
  });

  it.each([
    ["d6+: 4", ["d6"]],
    ["d6+: 4, 2", ["4, 2 (6 in total)", "4, 2 (6 in total)"]],
    ["2d6+: 4, 3 (7); 1, 1 (2)", ["4, 3 (7)", "1, 1 (2)"]],
    ["d6 > 3+: Pass, Fail", ["1 Pass, 1 Fail", "1 Pass, 1 Fail"]],
  ])("of %s are %j", (markdown, expected) => {
    expect(tooltipsOf(showRow(markdown))).toEqual(expected);
  });
});

describe("Turning a single die into a row", () => {
  it("rolls one more next to it", () => {
    const die = showDie("d20,red,show: 14");
    choose(die, "Roll one more");

    expect(markdownOf(die)).toMatch(/^d20\+,red,show: 14, \d+$/);
    expect(die.onChange).toHaveBeenCalledTimes(1);
    expect(die.widget.needsRedraw).toBe(true);
  });

  it("keeps the rolls of both", () => {
    const die = showDie("2d6: 3, 4 (7)");
    choose(die, "Roll one more");

    expect(markdownOf(die)).toMatch(/^2d6\+: 3, 4 \(7\); \d, \d \(\d+\)$/);
  });

  it("only adds the plus with Keep adding", () => {
    const die = showDie("d20: 14");
    choose(die, "Keep adding");

    expect(markdownOf(die)).toBe("d20+: 14");
  });

  it("isn't offered before the first roll, or while locked", () => {
    openMenu(showDie("d20"));
    expect(menuItem("Roll one more").disabled).toBe(true);
    expect(menuItem("Keep adding").disabled).toBe(false);

    openMenu(showDie("!d20: 14"));
    expect(menuItem("Roll one more").disabled).toBe(true);
    expect(menuItem("Keep adding").disabled).toBe(true);
  });
});

describe("Cards and dominoes that keep adding", () => {
  it("deals two, and then one at a time", () => {
    const cards = showCards("2dC+");
    expect(lightOnes(cards)).toBe(2);
    expect(cards.widget.el.querySelectorAll(".srt-draw-plus")).toHaveLength(1);

    click(cards);
    expect(cards.widget.drawnItems).toHaveLength(2);
    expect(lightOnes(cards)).toBe(1);

    const firstTwo = [...cards.widget.drawnItems];
    click(cards);
    expect(cards.widget.drawnItems).toHaveLength(3);
    expect(cards.widget.drawnItems.slice(0, 2)).toEqual(firstTwo);

    expect(cards.onChange).toHaveBeenCalledTimes(2);
    expect(markdownOf(cards)).toBe(
      `2dC+: ${cards.widget.drawnItems.join(", ")}`,
    );
  });

  it("never draws the same one twice, until the set is empty", () => {
    const tiles = showCards("dD+: 5-3");

    for (let clicks = 0; clicks < 40; clicks++) {
      press(tiles);
      vi.advanceTimersByTime(35);
    }
    wait();

    const { drawnItems } = tiles.widget;
    expect(drawnItems[0]).toBe("5-3");
    expect(drawnItems.map(sameWayAround).sort()).toEqual(
      createFullSet("dominoes", 6).map(sameWayAround).sort(),
    );
    expect(lightOnes(tiles)).toBe(0);
    expect(tiles.onChange).toHaveBeenCalledTimes(1);
  });

  it("keeps the others still while a new one is drawn", () => {
    const cards = showCards("dC+: K♥, 7♠");
    const ranksOf = () =>
      buttonsOf(cards)
        .slice(0, 2)
        .map((buttonEl) => buttonEl.textContent);

    press(cards);
    for (let time = 0; time < 400; time += 20) {
      vi.advanceTimersByTime(20);
      expect(ranksOf()).toEqual(["K", "7"]);
      expect(buttonsOf(cards)).toHaveLength(4);
    }
  });

  it("takes the last one back with Shift, also while it moves", () => {
    const cards = showCards("dC+: K♥, 7♠");
    click(cards, 0, { shiftKey: true });
    expect(markdownOf(cards)).toBe("dC+: K♥");

    press(cards);
    press(cards);
    vi.advanceTimersByTime(100);
    press(cards, 0, { shiftKey: true });
    wait();
    expect(cards.widget.drawnItems).toHaveLength(2);
    expect(buttonsOf(cards)).toHaveLength(3);
  });

  it("removes the clicked one, the last one, or all", () => {
    const cards = showCards("2dC+: K♥, 7♠, 10♦, 4♣");

    choose(cards, "Remove this one", 1);
    expect(markdownOf(cards)).toBe("2dC+: K♥, 10♦, 4♣");

    choose(cards, "Remove the last one", 3);
    expect(markdownOf(cards)).toBe("2dC+: K♥, 10♦");

    choose(cards, "Start over");
    expect(markdownOf(cards)).toBe("2dC+");
    expect(lightOnes(cards)).toBe(2);
  });

  it("turns Keep adding on and off", () => {
    const cards = showCards("dC: K♥");
    choose(cards, "Keep adding");
    expect(markdownOf(cards)).toBe("dC+: K♥");
    expect(lightOnes(cards)).toBe(1);

    click(cards);
    choose(cards, "Keep adding");
    expect(markdownOf(cards)).toMatch(/^2dC: K♥, /);
    expect(lightOnes(cards)).toBe(0);
  });

  it("hides the light one when locked", () => {
    const cards = showCards("dC+: K♥, 7♠");
    choose(cards, "Lock");

    expect(markdownOf(cards)).toBe("!dC+: K♥, 7♠");
    expect(buttonsOf(cards)).toHaveLength(2);
    expect(buttonsOf(showCards("!2dC+"))).toHaveLength(2);

    click(cards);
    click(cards, 0, { shiftKey: true });
    expect(markdownOf(cards)).toBe("!dC+: K♥, 7♠");
  });
});

describe("Saving a row in the note", () => {
  it("finds it among other dice, before and after it became a row", async () => {
    vi.useRealTimers();

    const { searchRegex } = INLINE_ELEMENTS.find(
      ({ type }) => type === "dice",
    ) as { searchRegex: RegExp };

    let note = "`d6: 1` and `d6: 1` and `d6+: 1, 2`";
    const vault = {
      process: async (_file: unknown, change: (text: string) => string) => {
        note = change(note);
        return note;
      },
    };
    const save = (replaceIndex: number, expectedText: string, value: string) =>
      replaceInFile({
        vault: vault as any,
        file: {} as any,
        regex: searchRegex,
        lineStart: 0,
        lineEnd: 0,
        replaceIndex,
        expectedText,
        newValue: value,
      });

    await save(1, "`d6: 1`", "`d6+: 1, 5`");
    await save(1, "`d6+: 1, 5`", "`d6+: 1, 5, 4`");
    await save(2, "`d6+: 1, 2`", "`d6+: 1`");

    expect(note).toBe("`d6: 1` and `d6+: 1, 5, 4` and `d6+: 1`");
  });
});

describe("Clicking while Reading view draws the note again", () => {
  /** A note with one paragraph, and a view that shows it */
  const openNote = (markdown: string) => {
    const file = Object.assign(new TFile(), { path: "Note.md" });
    const containerEl = document.createElement("div");
    document.body.append(containerEl);

    const note = { text: markdown };
    const vault = {
      getAbstractFileByPath: () => file,
      process: (_file: TFile, change: (text: string) => string) => {
        note.text = change(note.text);
        return Promise.resolve(note.text);
      },
    };

    const postProcess = createReadingViewPostProcessor({
      app: { vault } as any,
      settings: { inlineEnabled: true },
    });

    /** Draw the note, but leave the old elements on screen for now */
    const draw = (view = containerEl) => {
      const sectionEl = document.createElement("p");
      sectionEl.createEl("code").textContent = note.text.replaceAll("`", "");

      postProcess(sectionEl, {
        sourcePath: "Note.md",
        containerEl: view,
        getSectionInfo: () => ({ lineStart: 0, lineEnd: 0, text: note.text }),
      } as any);

      return { sectionEl, showIt: () => view.replaceChildren(sectionEl) };
    };

    const clickRow = () =>
      containerEl
        .querySelector("button")!
        .dispatchEvent(new MouseEvent("click", { bubbles: true }));

    return { note, containerEl, draw, clickRow };
  };

  const resultsIn = (text: string) => text.split(": ")[1].split(", ").length;

  it.each(["`d6+: 4, 2`", "`dC+: K♥, 7♠`"])(
    "keeps a row that is still moving: %s",
    async (markdown) => {
      const { note, containerEl, draw, clickRow } = openNote(markdown);
      draw().showIt();

      clickRow();
      const movingEl = containerEl.querySelector("span");

      // The note is drawn again, and then clicked again
      draw().showIt();
      expect(containerEl.querySelector("span")).toBe(movingEl);
      clickRow();

      wait();
      await Promise.resolve();
      expect(resultsIn(note.text)).toBe(4);
    },
  );

  it("counts a click on the old row, just before the new one shows", () => {
    const { note, draw, clickRow } = openNote("`d6+: 4, 2`");
    draw().showIt();

    const redraw = draw();
    clickRow();
    vi.advanceTimersByTime(1);
    redraw.showIt();
    clickRow();

    wait();
    expect(resultsIn(note.text)).toBe(4);
  });

  it("draws a new row when nothing moves, or when the note changed", () => {
    const { note, containerEl, draw, clickRow } = openNote("`d6+: 4, 2`");
    draw().showIt();
    const firstEl = containerEl.querySelector("span");

    draw().showIt();
    expect(containerEl.querySelector("span")).not.toBe(firstEl);

    clickRow();
    note.text = "`d6+: 1`";
    draw().showIt();
    expect(containerEl.querySelectorAll("button")).toHaveLength(2);
  });

  it("doesn't take the row out of another view of the same note", () => {
    const { containerEl, draw, clickRow } = openNote("`d6+: 4, 2`");
    draw().showIt();
    clickRow();

    const otherView = document.createElement("div");
    draw(otherView).showIt();

    expect(containerEl.querySelectorAll("button")).toHaveLength(4);
    expect(otherView.querySelectorAll("button")).toHaveLength(3);
  });
});
