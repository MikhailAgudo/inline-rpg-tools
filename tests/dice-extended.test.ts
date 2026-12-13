import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { EditorSelection, EditorState, Text } from "@codemirror/state";
import { Decoration, EditorView, WidgetType } from "@codemirror/view";
import { afterEach, describe, expect, it, vi } from "vitest";

const { syntaxTreeMock } = vi.hoisted(() => ({
  syntaxTreeMock: vi.fn(),
}));

vi.mock("@codemirror/language", async () => {
  const actual = await vi.importActual<typeof import("@codemirror/language")>(
    "@codemirror/language",
  );
  return { ...actual, syntaxTree: syntaxTreeMock };
});

import { editorLivePreviewField, TFile } from "obsidian";
import {
  CLOCK_REGEX,
  CLOCK_SEARCH_REGEX,
  ClockWidget,
  LIMITED_COUNTER_REGEX,
  LIMITED_COUNTER_SEARCH_REGEX,
  COUNTER_REGEX,
  COUNTER_SEARCH_REGEX,
  LimitedCounterWidget,
  CounterWidget,
  DICE_REGEX,
  DICE_SEARCH_REGEX,
  DiceWidget,
  TAB_STOP_REGEX,
  TRACK_REGEX,
  TRACK_SEARCH_REGEX,
  TrackWidget,
} from "../src/inline/widgets";
import { refreshInlineWidgets, createLivePreviewExtension } from "../src/inline/live";
import { LivePreviewWidget } from "../src/inline/live/widgets";
import { createReadingViewPostProcessor } from "../src/inline/read";
import { DEFAULT_SETTINGS, InlineRpgToolsSettingTab } from "../src/settings";

type MockMenuItem = {
  title: string;
  checked?: boolean;
  disabled?: boolean;
  click?: (event: MouseEvent) => void;
  submenu?: { items: Array<MockMenuItem | "separator"> };
};
type MockMenu = { items: Array<MockMenuItem | "separator"> };
type InlineNode = { from: number; to: number; name?: string };
type DecorationEntry = { from: number; to: number; widget: WidgetType };

const views: EditorView[] = [];

const rollValue = (face: number, sides: number): number => (face - 0.5) / sides;

const mockRandomSequence = (sequence: number[], fallback?: number) => {
  let index = 0;
  return vi.spyOn(Math, "random").mockImplementation(() => {
    if (index < sequence.length) {
      return sequence[index++];
    }
    if (fallback !== undefined) {
      return fallback;
    }
    return sequence[index++ % sequence.length];
  });
};

const fire = (
  handler: ((event: MouseEvent) => unknown) | null | undefined,
  options: MouseEventInit = {},
) => {
  handler?.(new MouseEvent("click", options));
};

const fireContextMenu = (
  handler: ((event: MouseEvent) => unknown) | null | undefined,
  options: MouseEventInit = {},
) => {
  handler?.(new MouseEvent("contextmenu", options));
};

const menuItem = (title: string, menu?: MockMenu): MockMenuItem => {
  const activeMenu = menu ?? (globalThis as any).__lastObsidianMenu;
  const result = activeMenu?.items.find(
    (item: MockMenuItem | "separator") =>
      item !== "separator" && item.title === title,
  );
  if (!result || result === "separator") {
    throw new Error(`Missing menu item: ${title}`);
  }
  return result;
};

const findMenuItem = (
  title: string,
  menu?: MockMenu,
): MockMenuItem | undefined => {
  const activeMenu = menu ?? (globalThis as any).__lastObsidianMenu;
  const result = activeMenu?.items.find(
    (item: MockMenuItem | "separator") =>
      item !== "separator" && item.title === title,
  );
  return result && result !== "separator" ? result : undefined;
};

const clickMenuItemIfEnabled = (item: MockMenuItem | undefined) => {
  if (!item || item.disabled) return;
  item.click?.(new MouseEvent("click"));
};

const rollWidget = async (
  markdown: string,
  sequence: number[],
  fallback?: number,
) => {
  vi.useFakeTimers();
  mockRandomSequence(sequence, fallback);

  const dice = new DiceWidget({ markdown });
  const onChange = vi.fn();
  dice.generateDOM({ onChange });

  fire(dice.valueEl.onclick);
  await vi.runAllTimersAsync();

  return { dice, onChange };
};

const repeatAlternating = (
  oddTick: number[],
  evenTick: number[],
  ticks = 6,
): number[] => {
  const result: number[] = [];
  for (let tick = 0; tick < ticks; tick++) {
    result.push(...(tick % 2 === 0 ? oddTick : evenTick));
  }
  return result;
};

const codeNodes = (doc: string): InlineNode[] => {
  const nodes: InlineNode[] = [];
  const codeSpan = /`[^`]*`/g;
  let match: RegExpExecArray | null;
  while ((match = codeSpan.exec(doc))) {
    nodes.push({ from: match.index, to: match.index + match[0].length });
  }
  return nodes;
};

const useDocSyntaxNodes = () => {
  syntaxTreeMock.mockImplementation((state: EditorState) => {
    const nodes = codeNodes(state.doc.toString());
    return {
      iterate: ({ from, to, enter }: any) => {
        for (const node of nodes) {
          if (node.from <= to && node.to >= from) {
            enter({
              from: node.from,
              to: node.to,
              type: { name: node.name ?? "inline-code" },
              node: { from: node.from, to: node.to },
            });
          }
        }
      },
    };
  });
};

const createLiveView = (
  doc: string,
  settings: Record<string, any> = { ...DEFAULT_SETTINGS },
  selection = EditorSelection.single(doc.length),
) => {
  const pluginObj = { settings };
  const extension = createLivePreviewExtension(pluginObj as any);
  const state = EditorState.create({
    doc,
    selection,
    extensions: [editorLivePreviewField, extension],
  });
  const parent = document.createElement("div");
  document.body.appendChild(parent);
  const view = new EditorView({ state, parent });
  views.push(view);
  return { view, plugin: view.plugin(extension) as any, pluginObj };
};

const decorationEntries = (plugin: any): DecorationEntry[] => {
  const entries: DecorationEntry[] = [];
  plugin.decorations.between(
    0,
    Number.MAX_SAFE_INTEGER,
    (from: number, to: number, value: Decoration) => {
      entries.push({ from, to, widget: value.spec.widget });
    },
  );
  return entries;
};

const makeReadPlugin = (options?: {
  content?: string;
  settings?: Record<string, any>;
}) => {
  let content = options?.content ?? "";
  const vault = {
    getAbstractFileByPath: vi.fn(() => new TFile("note.md")),
    process: vi.fn((_file: unknown, update: (value: string) => string) => {
      content = update(content);
    }),
  };
  return {
    plugin: {
      settings: {
        ...DEFAULT_SETTINGS,
        ...options?.settings,
      },
      app: { vault },
    } as any,
    vault,
    getContent: () => content,
  };
};

afterEach(() => {
  for (const view of views.splice(0)) {
    const parent = view.dom.parentElement;
    view.destroy();
    parent?.remove();
  }
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.restoreAllMocks();
  syntaxTreeMock.mockReset();
});

describe("extended dice notation syntax", () => {
  it.each([
    "`4d6kh3`",
    "`2d20kl1`",
    "`3d6dl1`",
    "`4d10dh2`",
    "`1d4!`",
    "`1d4!2`",
    "`1d6!+5`",
    "`1d6!-2`",
    "`3d6!`",
    "`3d6sa3`",
    "`3d20sb12`",
    "`!1d4!`",
    "`4d6kh3,red: 6, 5, 4 (15)`",
    "`1d4!: 4, 4, 2 (10)`",
    "`1d4!2: 4, 4, 4 (12)`",
    "`1d6!+5: 6, 3, 5 (14)`",
    "`3d6!: 6, 2, 3, 6, 6, 1 (24)`",
    "`3d6sa3: 1, 0, 1 (2)`",
    "`3d20sb12: 1, 0, 0 (1)`",
    "`1d20>10`",
    "`1d20>=15`",
    "`1d20 >= 15`",
    "`2d6 < 7`",
    "`4d6kh3 <= 12`",
    "`1d6-10>=-7`",
    "`4dF > -1`",
    "`1d20>=15: Pass`",
    "`4d6kh3 > 12: 6, 5, 4 (Pass)`",
    "`2d6+5: Critical`",
    "`2 + 2d6 + 1d4 + 8`",
    "`2+2d6+1d4+8`",
    "`2d6 - 1d4 - 2`",
    "`2 + 2d6 + 1d4 + 8 >= 20`",
    "`4d6kh3 + 1d4! - 2 > 14`",
    "`2 + 2d6 + 1d4 + 8,red: 5, 3, 4, 2, 8 (22)`",
  ])("recognizes extended dice notation %s", (notation) => {
    expect(DICE_REGEX.test(notation)).toBe(true);
    expect(notation.match(DICE_SEARCH_REGEX)).toEqual([notation]);
  });

  it.each(["`2 + 8`", "`5 + 3 - 1`", "`1d6+5!`", "`1d6-2!`", "`2d6+3!2`"])(
    "rejects non-dice or invalid dice notation %s",
    (notation) => {
      expect(DICE_REGEX.test(notation)).toBe(false);
    },
  );
});

describe("extended dice parsing, string output, and blank defaults", () => {
  it("parses and round-trips keep/drop, exploding, success pool, versus, and formula dice", () => {
    const kh = new DiceWidget({ markdown: "`4d6kh3: 6, 5, 4 (15)`" });
    expect(kh.value).toBe(15);
    expect(kh.toMarkdown("`")).toBe("`4d6kh3: 6, 5, 4 (15)`");

    const dl = new DiceWidget({ markdown: "`3d6dl1: 5, 4 (9)`" });
    expect(dl.value).toBe(9);
    expect(dl.toMarkdown("`")).toBe("`3d6dl1: 5, 4 (9)`");

    const dh = new DiceWidget({ markdown: "`4d10dh2: 3, 5 (8)`" });
    expect(dh.value).toBe(8);
    expect(dh.toMarkdown("`")).toBe("`4d10dh2: 3, 5 (8)`");

    const exploding = new DiceWidget({
      markdown: "`1d4!: 4, 4, 2 (10)`",
    });
    expect(exploding.value).toBe(10);
    expect(exploding.toMarkdown("`")).toMatch(/^`1?d4!: 4, 4, 2 \(10\)`$/);

    const capped = new DiceWidget({
      markdown: "`1d4!2: 4, 4, 4 (12)`",
    });
    expect(capped.value).toBe(12);
    expect(capped.toMarkdown("`")).toMatch(/^`1?d4!2: 4, 4, 4 \(12\)`$/);

    const multi = new DiceWidget({
      markdown: "`3d6!: 6, 2, 3, 6, 6, 1 (24)`",
    });
    expect(multi.value).toBe(24);
    expect(multi.toMarkdown("`")).toBe("`3d6!: 6, 2, 3, 6, 6, 1 (24)`");

    const above = new DiceWidget({ markdown: "`3d6sa3: 1, 0, 1 (2)`" });
    expect(above.value).toBe(2);
    expect(above.toMarkdown("`")).toBe("`3d6sa3: 1, 0, 1 (2)`");

    const below = new DiceWidget({
      markdown: "`3d20sb12: 1, 0, 0 (1)`",
    });
    expect(below.value).toBe(1);
    expect(below.toMarkdown("`")).toBe("`3d20sb12: 1, 0, 0 (1)`");

    const versusSingle = new DiceWidget({
      markdown: "`1d20>=15: Pass`",
    });
    versusSingle.generateDOM({});
    expect(versusSingle.valueEl.innerText).toBe("✓");
    expect(versusSingle.toMarkdown("`")).toMatch(/^`1?d20 ?>= ?15: Pass`$/);

    const versusMulti = new DiceWidget({
      markdown: "`4d6kh3 >= 12: 6, 5, 4 (Pass)`",
    });
    versusMulti.generateDOM({});
    expect(versusMulti.valueEl.innerText).toBe("✓");
    expect(versusMulti.toMarkdown("`")).toMatch(
      /^`4d6kh3 ?>= ?12: 6, 5, 4 \(Pass\)`$/,
    );

    const formula = new DiceWidget({
      markdown: "`2 + 2d6 + 1d4 + 8: 5, 3, 4, 2, 8 (22)`",
    });
    formula.generateDOM({});
    expect(formula.valueEl.innerText).toBe("22");
    expect(formula.toMarkdown("`")).toMatch(
      /^`2 ?\+ ?2d6 ?\+ ?1?d4 ?\+ ?8: 5, 3, 4, 2, 8 \(22\)`$/,
    );
  });

  it("displays and preserves arbitrary saved string results", () => {
    const crit = new DiceWidget({ markdown: "`2d6+5: Critical`" });
    const onChange = vi.fn();
    crit.generateDOM({ onChange });

    expect(crit.valueEl.innerText).toBe("Critical");
    expect(crit.toMarkdown("`")).toBe("`2d6+5: Critical`");

    fireContextMenu(crit.el.oncontextmenu);
    const colorMenu = menuItem("Color").submenu as MockMenu;
    menuItem("Blue", colorMenu).click?.(new MouseEvent("click"));

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(crit.toMarkdown("`")).toBe("`2d6+5,blue: Critical`");
  });

  it("renders blank text by default on unrolled dice and reflects configured color on the SVG graphic", () => {
    for (const notation of [
      "`d20`",
      "`2d6+5`",
      "`4d6kh3`",
      "`1d20>=15`",
      "`2 + 2d6 + 1d4 + 8`",
    ]) {
      const dice = new DiceWidget({ markdown: notation });
      dice.generateDOM({});
      expect(dice.valueEl.innerText.trim()).toBe("");
      expect(dice.svgEl.querySelector("path")).not.toBeNull();
    }

    const redDie = new DiceWidget({ markdown: "`d20,red`" });
    redDie.generateDOM({});
    expect(redDie.valueEl.innerText.trim()).toBe("");
    const redPath = redDie.svgEl.querySelector("path") as SVGPathElement;
    expect(redPath.style.fill).toBe("var(--color-red)");
    expect(redPath.style.stroke).toBe("var(--color-red)");

    const hexDie = new DiceWidget({
      markdown: "`2d6+1d4,#fb464c`",
    });
    hexDie.generateDOM({});
    expect(hexDie.valueEl.innerText.trim()).toBe("");
    const hexPath = hexDie.svgEl.querySelector("path") as SVGPathElement;
    expect(hexPath.style.fill).toBe("#fb464c");
    expect(hexPath.style.stroke).toBe("#fb464c");
  });

  it("rolls normally when an initially blank unrolled die is clicked", async () => {
    const { dice, onChange } = await rollWidget("`d6`", [
      rollValue(2, 6),
      rollValue(5, 6),
    ]);
    expect(["2", "5"]).toContain(dice.valueEl.innerText);
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});

describe("keep and drop dice rolling", () => {
  it("rolls 4d6kh3 and keeps only the 3 highest rolls in the output and sum", async () => {
    const setA = [2, 6, 4, 5].map((face) => rollValue(face, 6));
    const setB = [1, 3, 2, 4].map((face) => rollValue(face, 6));
    const { dice, onChange } = await rollWidget("`4d6kh3: 1, 1, 1 (3)`", [
      ...setA,
      ...setB,
    ]);

    const text = dice.toMarkdown("`");
    expect(text).toMatch(/^`4d6kh3: ([456]), ([456]), ([456]) \(15\)`$/);
    const rolls = text
      .slice("`4d6kh3: ".length, text.indexOf(" ("))
      .split(", ")
      .map(Number)
      .sort((a, b) => a - b);
    expect(rolls).toEqual([4, 5, 6]);
    expect(dice.valueEl.innerText).toBe("15");
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("rolls 2d20kl1 and keeps only the lowest roll in the output and value", async () => {
    const setA = [17, 4].map((face) => rollValue(face, 20));
    const setB = [9, 15].map((face) => rollValue(face, 20));
    const { dice, onChange } = await rollWidget("`2d20kl1: 20`", [
      ...setA,
      ...setB,
    ]);

    expect(dice.valueEl.innerText).toBe("4");
    expect(dice.toMarkdown("`")).toMatch(/^`2d20kl1: (?:4|4 \(4\))`$/);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("rolls 3d6dl1 and drops only one lowest die even when tied", async () => {
    const setA = [2, 5, 2].map((face) => rollValue(face, 6));
    const setB = [6, 1, 4].map((face) => rollValue(face, 6));
    const { dice, onChange } = await rollWidget("`3d6dl1: 6, 6 (12)`", [
      ...setA,
      ...setB,
    ]);

    const text = dice.toMarkdown("`");
    expect(text).toMatch(/^`3d6dl1: [25], [25] \(7\)`$/);
    const rolls = text
      .slice("`3d6dl1: ".length, text.indexOf(" ("))
      .split(", ")
      .map(Number)
      .sort((a, b) => a - b);
    expect(rolls).toEqual([2, 5]);
    expect(dice.valueEl.innerText).toBe("7");
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("rolls 4d10dh2 and drops only the two highest rolls", async () => {
    const setA = [9, 3, 9, 5].map((face) => rollValue(face, 10));
    const setB = [2, 8, 4, 7].map((face) => rollValue(face, 10));
    const { dice, onChange } = await rollWidget("`4d10dh2: 1, 1 (2)`", [
      ...setA,
      ...setB,
    ]);

    const text = dice.toMarkdown("`");
    expect(text).toMatch(/^`4d10dh2: [35], [35] \(8\)`$/);
    const rolls = text
      .slice("`4d10dh2: ".length, text.indexOf(" ("))
      .split(", ")
      .map(Number)
      .sort((a, b) => a - b);
    expect(rolls).toEqual([3, 5]);
    expect(dice.valueEl.innerText).toBe("8");
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});

describe("exploding dice rolling", () => {
  it("explodes 1d4! on max rolls and lists every roll as a separate die", async () => {
    const warmup = repeatAlternating([rollValue(2, 4)], [rollValue(3, 4)]);
    const finalRolls = [4, 4, 2].map((face) => rollValue(face, 4));
    const { dice, onChange } = await rollWidget("`1d4!: 1`", [
      ...warmup,
      ...finalRolls,
    ]);

    expect(dice.valueEl.innerText).toBe("10");
    expect(dice.toMarkdown("`")).toMatch(/^`1?d4!: 4, 4, 2 \(10\)`$/);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("does not explode 1d4! when the roll is below maximum", async () => {
    const warmup = repeatAlternating([rollValue(2, 4)], [rollValue(3, 4)]);
    const { dice } = await rollWidget("`1d4!: 1`", [
      ...warmup,
      rollValue(2, 4),
    ]);

    expect(dice.valueEl.innerText).toBe("2");
    expect(dice.toMarkdown("`")).toMatch(/^`1?d4!: (?:2|2 \(2\))`$/);
  });

  it("caps unbounded exploding dice at 100 explosions (101 total rolls)", async () => {
    const warmup = repeatAlternating([rollValue(2, 4)], [rollValue(3, 4)]);
    const { dice, onChange } = await rollWidget(
      "`1d4!: 1`",
      warmup,
      rollValue(4, 4),
    );

    expect(dice.valueEl.innerText).toBe("404");
    expect(dice.toMarkdown("`")).toMatch(/^`1?d4!: (?:4, ){100}4 \(404\)`$/);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("caps 1d4!2 at two explosions (three dice total)", async () => {
    const warmup = repeatAlternating([rollValue(2, 4)], [rollValue(3, 4)]);
    const { dice, onChange } = await rollWidget(
      "`1d4!2: 1`",
      warmup,
      rollValue(4, 4),
    );

    expect(dice.valueEl.innerText).toBe("12");
    expect(dice.toMarkdown("`")).toMatch(/^`1?d4!2: 4, 4, 4 \(12\)`$/);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("explodes each die independently in 3d6! and includes every roll in the output", async () => {
    const warmup = repeatAlternating(
      [2, 2, 2].map((face) => rollValue(face, 6)),
      [3, 3, 3].map((face) => rollValue(face, 6)),
    );
    const finalRolls = [6, 6, 2, 6, 1, 4].map((face) => rollValue(face, 6));
    const { dice, onChange } = await rollWidget("`3d6!: 1, 1, 1 (3)`", [
      ...warmup,
      ...finalRolls,
    ]);

    const text = dice.toMarkdown("`");
    expect(text).toMatch(/^`3d6!: (?:\d+, ){5}\d+ \(25\)`$/);
    const rolls = text
      .slice("`3d6!: ".length, text.indexOf(" ("))
      .split(", ")
      .map(Number)
      .sort((a, b) => a - b);
    expect(rolls).toEqual([1, 2, 4, 6, 6, 6]);
    expect(dice.valueEl.innerText).toBe("25");
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});

describe("success pool dice rolling", () => {
  it("counts rolls strictly above threshold for 3d6sa3 and outputs only 0s and 1s", async () => {
    const warmup = repeatAlternating(
      [4, 1, 1].map((face) => rollValue(face, 6)),
      [5, 5, 6].map((face) => rollValue(face, 6)),
    );
    const finalRolls = [4, 3, 6].map((face) => rollValue(face, 6));
    const { dice, onChange } = await rollWidget("`3d6sa3: 0, 0, 0 (0)`", [
      ...warmup,
      ...finalRolls,
    ]);

    expect(dice.valueEl.innerText).toBe("2");
    expect(dice.toMarkdown("`")).toBe("`3d6sa3: 1, 0, 1 (2)`");
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("counts rolls strictly below threshold for 3d20sb12 and outputs only 0s and 1s", async () => {
    const warmup = repeatAlternating(
      [15, 16, 17].map((face) => rollValue(face, 20)),
      [5, 6, 18].map((face) => rollValue(face, 20)),
    );
    const finalRolls = [11, 12, 19].map((face) => rollValue(face, 20));
    const { dice, onChange } = await rollWidget("`3d20sb12: 1, 1, 1 (3)`", [
      ...warmup,
      ...finalRolls,
    ]);

    expect(dice.valueEl.innerText).toBe("1");
    expect(dice.toMarkdown("`")).toBe("`3d20sb12: 1, 0, 0 (1)`");
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});

describe("versus output and compound multi-term formulas", () => {
  // The die shows a symbol; the markdown keeps the word
  const SYMBOL_ON_DIE: Record<string, string> = { Pass: "✓", Fail: "✗" };

  it.each([
    ["`1d20>10: Fail`", 11, "Pass"],
    ["`1d20>10: Pass`", 10, "Fail"],
    ["`1d20 >= 10: Fail`", 10, "Pass"],
    ["`1d20 >= 10: Pass`", 9, "Fail"],
    ["`1d20<10: Fail`", 9, "Pass"],
    ["`1d20<10: Pass`", 10, "Fail"],
    ["`1d20 <= 10: Fail`", 10, "Pass"],
    ["`1d20 <= 10: Pass`", 11, "Fail"],
  ])(
    "evaluates single-die versus %s for roll %i as %s without parentheses",
    async (notation, finalFace, expected) => {
      const warmup = repeatAlternating([rollValue(3, 20)], [rollValue(17, 20)]);
      const { dice, onChange } = await rollWidget(notation, [
        ...warmup,
        rollValue(finalFace, 20),
      ]);

      expect(dice.valueEl.innerText).toBe(SYMBOL_ON_DIE[expected]);
      expect(dice.toMarkdown("`")).toMatch(new RegExp(`: ${expected}\`$`));
      expect(dice.toMarkdown("`")).not.toContain(`(${expected})`);
      expect(onChange).toHaveBeenCalledTimes(1);
    },
  );

  it("does not hang on guaranteed or impossible versus targets", async () => {
    const guaranteed = await rollWidget("`1d20>=1: Pass`", [
      rollValue(5, 20),
      rollValue(12, 20),
    ]);
    expect(guaranteed.dice.valueEl.innerText).toBe("✓");
    expect(guaranteed.onChange).toHaveBeenCalledTimes(1);

    const impossible = await rollWidget("`1d6>10: Fail`", [
      rollValue(2, 6),
      rollValue(5, 6),
    ]);
    expect(impossible.dice.valueEl.innerText).toBe("✗");
    expect(impossible.onChange).toHaveBeenCalledTimes(1);
  });

  it("places Pass/Fail in parentheses for multi-die versus notations including keep/drop and success pools", async () => {
    const warmupKh = repeatAlternating(
      [1, 1, 1, 2].map((face) => rollValue(face, 6)),
      [5, 5, 5, 1].map((face) => rollValue(face, 6)),
    );
    const { dice: khVersus } = await rollWidget("`4d6kh3 > 12: 1, 1, 1 (Fail)`", [
      ...warmupKh,
      ...[2, 6, 4, 5].map((face) => rollValue(face, 6)),
    ]);
    expect(khVersus.valueEl.innerText).toBe("✓");
    expect(khVersus.toMarkdown("`")).toMatch(
      /^`4d6kh3 ?> ?12: [456], [456], [456] \(Pass\)`$/,
    );

    const warmupSa = repeatAlternating(
      [1, 1, 1].map((face) => rollValue(face, 6)),
      [6, 6, 6].map((face) => rollValue(face, 6)),
    );
    const { dice: saVersus } = await rollWidget(
      "`3d6sa3>=2: 0, 0, 0 (Fail)`",
      [...warmupSa, ...[4, 3, 6].map((face) => rollValue(face, 6))],
    );
    expect(saVersus.valueEl.innerText).toBe("✓");
    expect(saVersus.toMarkdown("`")).toMatch(
      /^`3d6sa3 ?>= ?2: 1, 0, 1 \(Pass\)`$/,
    );
  });

  it("supports negative target numbers in versus comparisons", async () => {
    const warmup = repeatAlternating([rollValue(1, 6)], [rollValue(6, 6)]);
    const { dice } = await rollWidget("`1d6 - 10 >= -7: 1, -10 (Fail)`", [
      ...warmup,
      rollValue(4, 6),
    ]);

    expect(dice.valueEl.innerText).toBe("✓");
    expect(dice.toMarkdown("`")).toMatch(
      /^`1?d6 ?- ?10 ?>= ?-7: 4, -10 \(Pass\)`$/,
    );
  });

  it("evaluates compound addition formulas listing rolled dice followed by individual constants", async () => {
    const warmup = repeatAlternating(
      [rollValue(1, 6), rollValue(2, 6), rollValue(1, 4)],
      [rollValue(3, 6), rollValue(4, 6), rollValue(2, 4)],
    );
    const { dice, onChange } = await rollWidget("`2 + 2d6 + 1d4 + 8`", [
      ...warmup,
      rollValue(5, 6),
      rollValue(3, 6),
      rollValue(4, 4),
    ]);

    expect(dice.valueEl.innerText).toBe("22");
    expect(dice.toMarkdown("`")).toMatch(
      /^`2 ?\+ ?2d6 ?\+ ?1?d4 ?\+ ?8: 5, 3, 4, 2, 8 \(22\)`$/,
    );
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("evaluates compound subtraction formulas displaying subtracted dice and constants as negative", async () => {
    const warmup = repeatAlternating(
      [rollValue(1, 6), rollValue(1, 6), rollValue(3, 4)],
      [rollValue(6, 6), rollValue(6, 6), rollValue(1, 4)],
    );
    const { dice, onChange } = await rollWidget("`2d6 - 1d4 - 2`", [
      ...warmup,
      rollValue(5, 6),
      rollValue(3, 6),
      rollValue(2, 4),
    ]);

    expect(dice.valueEl.innerText).toBe("4");
    expect(dice.toMarkdown("`")).toMatch(
      /^`2d6 ?- ?1?d4 ?- ?2: 5, 3, -2, -2 \(4\)`$/,
    );
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("lists modifiers after rolled dice on exploding-with-modifier formulas", async () => {
    const warmup = repeatAlternating([rollValue(2, 6)], [rollValue(3, 6)]);
    const { dice: plusDice } = await rollWidget("`1d6!+5`", [
      ...warmup,
      rollValue(6, 6),
      rollValue(3, 6),
    ]);
    expect(plusDice.valueEl.innerText).toBe("14");
    expect(plusDice.toMarkdown("`")).toMatch(/^`1?d6! ?\+ ?5: 6, 3, 5 \(14\)`$/);

    const { dice: minusDice } = await rollWidget("`1d6!-2`", [
      ...warmup,
      rollValue(6, 6),
      rollValue(4, 6),
    ]);
    expect(minusDice.valueEl.innerText).toBe("8");
    expect(minusDice.toMarkdown("`")).toMatch(/^`1?d6! ?- ?2: 6, 4, -2 \(8\)`$/);
  });

  it("combines compound formulas, extended dice modifiers, and versus comparisons", async () => {
    const warmup = repeatAlternating(
      [
        rollValue(1, 6),
        rollValue(1, 6),
        rollValue(1, 6),
        rollValue(2, 6),
        rollValue(1, 4),
      ],
      [
        rollValue(5, 6),
        rollValue(5, 6),
        rollValue(5, 6),
        rollValue(2, 6),
        rollValue(2, 4),
      ],
    );
    const { dice, onChange } = await rollWidget("`4d6kh3 + 1d4! - 2 >= 19`", [
      ...warmup,
      rollValue(2, 6),
      rollValue(6, 6),
      rollValue(4, 6),
      rollValue(5, 6),
      rollValue(4, 4),
      rollValue(2, 4),
    ]);

    expect(dice.valueEl.innerText).toBe("✓");
    const text = dice.toMarkdown("`");
    expect(text).toMatch(
      /^`4d6kh3 ?\+ ?1?d4! ?- ?2 ?>= ?19: [456], [456], [456], 4, 2, -2 \(Pass\)`$/,
    );
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});

describe("extended lock prefix support across all interactive widgets", () => {
  it("recognizes leading ! lock syntax in single and global regexes without cross-matching", () => {
    const cases: Array<[string, RegExp, RegExp]> = [
      ["`!5`", COUNTER_REGEX, COUNTER_SEARCH_REGEX],
      ["`!-12`", COUNTER_REGEX, COUNTER_SEARCH_REGEX],
      ["`!3/5`", LIMITED_COUNTER_REGEX, LIMITED_COUNTER_SEARCH_REGEX],
      ["`!-2/5`", LIMITED_COUNTER_REGEX, LIMITED_COUNTER_SEARCH_REGEX],
      ["`!boxes: 2/4`", TRACK_REGEX, TRACK_SEARCH_REGEX],
      ["`!smcircles,blue: 1/5`", TRACK_REGEX, TRACK_SEARCH_REGEX],
      ["`!clock: 1/6`", CLOCK_REGEX, CLOCK_SEARCH_REGEX],
      ["`!lgc,#fb464c,24: 2/8`", CLOCK_REGEX, CLOCK_SEARCH_REGEX],
    ];

    const allRegexes = [
      DICE_REGEX,
      COUNTER_REGEX,
      LIMITED_COUNTER_REGEX,
      TRACK_REGEX,
      CLOCK_REGEX,
      TAB_STOP_REGEX,
    ];

    for (const [text, single, global] of cases) {
      expect(single.test(text)).toBe(true);
      expect(text.match(global)).toEqual([text]);
      expect(allRegexes.filter((rx) => rx.test(text))).toHaveLength(1);
    }
  });

  it("locks simple counters with !, preserves +/- right-click ±10 when unlocked, and toggles Lock via value context menu", () => {
    const locked = new CounterWidget({ markdown: "`!5`" });
    const onChange = vi.fn();
    locked.generateDOM({ onChange });

    expect(locked.value).toBe(5);
    expect(locked.toMarkdown("`")).toBe("`!5`");
    expect(locked.el.classList.contains("srt-count-disabled")).toBe(true);

    fire(locked.plusEl.onclick);
    fire(locked.minusEl.onclick, { shiftKey: true });
    fireContextMenu(locked.plusEl.oncontextmenu);
    fireContextMenu(locked.minusEl.oncontextmenu);
    expect(locked.value).toBe(5);
    expect(onChange).not.toHaveBeenCalled();

    fireContextMenu(locked.valueEl.oncontextmenu);
    menuItem("Lock").click?.(new MouseEvent("click"));
    expect(locked.toMarkdown("`")).toBe("`5`");
    expect(locked.el.classList.contains("srt-count-disabled")).toBe(false);
    expect(onChange).toHaveBeenCalledTimes(1);

    fireContextMenu(locked.plusEl.oncontextmenu);
    expect(locked.value).toBe(15);
    fireContextMenu(locked.minusEl.oncontextmenu);
    expect(locked.value).toBe(5);
    expect(onChange).toHaveBeenCalledTimes(3);

    fireContextMenu(locked.valueEl.oncontextmenu);
    menuItem("Lock").click?.(new MouseEvent("click"));
    expect(locked.toMarkdown("`")).toBe("`!5`");
    expect(locked.el.classList.contains("srt-count-disabled")).toBe(true);
  });

  it("locks limited counters with !, blocks edits and menu mutations, and preserves ! when converting to clock or boxes", () => {
    const counter = new LimitedCounterWidget({ markdown: "`!3/5`" });
    const onChange = vi.fn();
    counter.generateDOM({ onChange });

    expect(counter.value).toBe(3);
    expect(counter.max).toBe(5);
    expect(counter.toMarkdown("`")).toBe("`!3/5`");
    expect(counter.el.classList.contains("srt-count-disabled")).toBe(true);

    fire(counter.plusEl.onclick);
    fire(counter.minusEl.onclick);
    fireContextMenu(counter.plusEl.oncontextmenu);
    fireContextMenu(counter.minusEl.oncontextmenu);
    expect(counter.value).toBe(3);
    expect(counter.max).toBe(5);
    expect(onChange).not.toHaveBeenCalled();

    fireContextMenu(counter.valueEl.oncontextmenu);
    clickMenuItemIfEnabled(findMenuItem("Reset"));
    clickMenuItemIfEnabled(findMenuItem("Drain"));
    const addValSub = findMenuItem("Add value");
    if (addValSub && !addValSub.disabled && addValSub.submenu) {
      clickMenuItemIfEnabled(findMenuItem("+1", addValSub.submenu));
    }
    const addMaxSub = findMenuItem("Add max");
    if (addMaxSub && !addMaxSub.disabled && addMaxSub.submenu) {
      clickMenuItemIfEnabled(findMenuItem("+1", addMaxSub.submenu));
    }
    expect(counter.value).toBe(3);
    expect(counter.max).toBe(5);

    fireContextMenu(counter.valueEl.oncontextmenu);
    menuItem("Make clock").click?.(new MouseEvent("click"));
    expect(counter.toMarkdown("`")).toBe("`!clock: 3/5`");

    const counterBoxes = new LimitedCounterWidget({ markdown: "`!3/5`" });
    counterBoxes.generateDOM({ onChange: vi.fn() });
    fireContextMenu(counterBoxes.valueEl.oncontextmenu);
    menuItem("Make boxes").click?.(new MouseEvent("click"));
    expect(counterBoxes.toMarkdown("`")).toBe("`!boxes: 3/5`");

    const toggleable = new LimitedCounterWidget({ markdown: "`!3/5`" });
    const toggleChange = vi.fn();
    toggleable.generateDOM({ onChange: toggleChange });
    fireContextMenu(toggleable.valueEl.oncontextmenu);
    menuItem("Lock").click?.(new MouseEvent("click"));
    expect(toggleable.toMarkdown("`")).toBe("`3/5`");
    expect(toggleable.el.classList.contains("srt-count-disabled")).toBe(false);
    expect(toggleChange).toHaveBeenCalledTimes(1);
  });

  it("locks progress tracks with !, blocks clicks and menu mutations, and toggles Lock via context menu", () => {
    const track = new TrackWidget({
      markdown: "`!boxes,red: 2/4`",
      markEveryFifth: true,
    });
    const onChange = vi.fn();
    track.generateDOM({ onChange });

    expect(track.toMarkdown("`")).toBe("`!boxes,red: 2/4`");
    expect(track.el.classList.contains("srt-track-disabled")).toBe(true);

    fire(track.btnEls[3].onclick);
    expect(track.value).toBe(2);
    expect(onChange).not.toHaveBeenCalled();

    fireContextMenu(track.el.oncontextmenu);
    for (const action of ["Advance", "Subtract", "Fill", "Reset"]) {
      clickMenuItemIfEnabled(findMenuItem(action));
    }
    expect(track.value).toBe(2);
    expect(onChange).not.toHaveBeenCalled();

    fireContextMenu(track.el.oncontextmenu);
    menuItem("Lock").click?.(new MouseEvent("click"));
    expect(track.toMarkdown("`")).toBe("`boxes,red: 2/4`");
    expect(track.el.classList.contains("srt-track-disabled")).toBe(false);
    expect(onChange).toHaveBeenCalledTimes(1);

    fire(track.btnEls[3].onclick);
    expect(track.value).toBe(4);
  });

  it("locks clocks with !, blocks clicks and menu mutations, and toggles Lock via context menu", () => {
    const clock = new ClockWidget({ markdown: "`!clock,blue: 1/4`" });
    const onChange = vi.fn();
    clock.generateDOM({ onChange });

    expect(clock.toMarkdown("`")).toBe("`!clock,blue: 1/4`");
    expect(clock.el.classList.contains("srt-clock-disabled")).toBe(true);

    fire(clock.btnEl.onclick);
    fire(clock.btnEl.onclick, { shiftKey: true });
    expect(clock.value).toBe(1);
    expect(onChange).not.toHaveBeenCalled();

    fireContextMenu(clock.btnEl.oncontextmenu);
    for (const action of ["Advance", "Subtract", "Fill", "Reset"]) {
      clickMenuItemIfEnabled(findMenuItem(action));
    }
    expect(clock.value).toBe(1);
    expect(onChange).not.toHaveBeenCalled();

    fireContextMenu(clock.btnEl.oncontextmenu);
    menuItem("Lock").click?.(new MouseEvent("click"));
    expect(clock.toMarkdown("`")).toBe("`clock,blue: 1/4`");
    expect(clock.el.classList.contains("srt-clock-disabled")).toBe(false);
    expect(onChange).toHaveBeenCalledTimes(1);

    fire(clock.btnEl.onclick);
    expect(clock.value).toBe(2);
  });

  it("includes disabled styling selectors for counters, tracks, and clocks in plugin.scss", () => {
    const scss = readFileSync(
      resolve(__dirname, "../src/styles/plugin.scss"),
      "utf8",
    );
    expect(scss).toContain("srt-count-disabled");
    expect(scss).toContain("srt-track-disabled");
    expect(scss).toContain("srt-clock-disabled");
  });
});

describe("expanded settings and live/reading view integration", () => {
  it("defines default values and exposes settings tab toggles for every new setting", async () => {
    expect(DEFAULT_SETTINGS).toMatchObject({
      inlineEnabled: true,
      inlineProgressHighlight: true,
      inlineDice: true,
      inlineCount: true,
      inlineTrack: true,
      inlineClock: true,
      inlineSpace: true,
      inlineLocked: false,
    });

    const settings = { ...DEFAULT_SETTINGS };
    const saveSettings = vi.fn(async () => undefined);
    const tab = new InlineRpgToolsSettingTab(
      {} as any,
      { settings, saveSettings } as any,
    );
    tab.display();

    const settingItems: any[] =
      (tab.containerEl as any).__obsidianSettings ?? [];
    const toggles = settingItems.flatMap((s) => s.toggles ?? []);
    expect(toggles.length).toBeGreaterThanOrEqual(8);

    const toggledKeys = new Set<string>();
    for (const toggle of toggles) {
      const before = { ...settings };
      await toggle.onChangeCb?.(!toggle.value);
      for (const key of Object.keys(before) as Array<keyof typeof before>) {
        if (settings[key] !== before[key]) {
          toggledKeys.add(key);
        }
      }
    }

    expect(toggledKeys.has("inlineDice")).toBe(true);
    expect(toggledKeys.has("inlineCount")).toBe(true);
    expect(toggledKeys.has("inlineTrack")).toBe(true);
    expect(toggledKeys.has("inlineClock")).toBe(true);
    expect(toggledKeys.has("inlineSpace")).toBe(true);
    expect(toggledKeys.has("inlineLocked")).toBe(true);
    expect(saveSettings).toHaveBeenCalled();
  });

  it("enforces per-widget toggles in reading view", () => {
    const html =
      "<code>d6</code> <code>2</code> <code>1/4</code> <code>boxes: 1/4</code> <code>clock: 1/4</code> <code> </code>";

    const renderWith = (override: Record<string, any>) => {
      const { plugin } = makeReadPlugin({ settings: override });
      const container = document.createElement("p");
      container.innerHTML = html;
      createReadingViewPostProcessor(plugin)(container, {
        sourcePath: "note.md",
        getSectionInfo: () => ({ lineStart: 0, lineEnd: 0 }),
      } as any);
      return container;
    };

    const noDice = renderWith({ inlineDice: false });
    expect(noDice.querySelector(".srt-dice")).toBeNull();
    expect(noDice.querySelectorAll(".srt-count")).toHaveLength(2);
    expect(noDice.querySelector(".srt-track")).not.toBeNull();
    expect(noDice.querySelector(".srt-clock")).not.toBeNull();
    expect(noDice.querySelector(".srt-space")).not.toBeNull();
    expect(Array.from(noDice.querySelectorAll("code")).map((el) => el.innerText)).toEqual(["d6"]);

    const noCount = renderWith({ inlineCount: false });
    expect(noCount.querySelector(".srt-dice")).not.toBeNull();
    expect(noCount.querySelectorAll(".srt-count")).toHaveLength(0);
    expect(Array.from(noCount.querySelectorAll("code")).map((el) => el.innerText)).toEqual(["2", "1/4"]);

    const noTrack = renderWith({ inlineTrack: false });
    expect(noTrack.querySelector(".srt-track")).toBeNull();
    expect(Array.from(noTrack.querySelectorAll("code")).map((el) => el.innerText)).toEqual(["boxes: 1/4"]);

    const noClock = renderWith({ inlineClock: false });
    expect(noClock.querySelector(".srt-clock")).toBeNull();
    expect(Array.from(noClock.querySelectorAll("code")).map((el) => el.innerText)).toEqual(["clock: 1/4"]);

    const noSpace = renderWith({ inlineSpace: false });
    expect(noSpace.querySelector(".srt-space")).toBeNull();
    expect(Array.from(noSpace.querySelectorAll("code")).map((el) => el.innerText)).toEqual([" "]);
  });

  it("enforces inlineLocked globally in reading view without adding ! to markdown", async () => {
    vi.useFakeTimers();
    const initial =
      "`d6: 3` `2` `1/4` `boxes: 1/4` `clock: 1/4`";
    const { plugin, vault, getContent } = makeReadPlugin({
      content: initial,
      settings: { inlineLocked: true },
    });

    const container = document.createElement("p");
    container.innerHTML =
      "<code>d6: 3</code> <code>2</code> <code>1/4</code> <code>boxes: 1/4</code> <code>clock: 1/4</code>";

    createReadingViewPostProcessor(plugin)(container, {
      sourcePath: "note.md",
      getSectionInfo: () => ({ lineStart: 0, lineEnd: 0 }),
    } as any);

    const diceEl = container.querySelector(".srt-dice") as HTMLElement;
    const counts = container.querySelectorAll(".srt-count");
    const trackEl = container.querySelector(".srt-track") as HTMLElement;
    const clockEl = container.querySelector(".srt-clock") as HTMLElement;

    expect(diceEl.classList.contains("srt-dice-disabled")).toBe(true);
    expect(counts[0].classList.contains("srt-count-disabled")).toBe(true);
    expect(counts[1].classList.contains("srt-count-disabled")).toBe(true);
    expect(trackEl.classList.contains("srt-track-disabled")).toBe(true);
    expect(clockEl.classList.contains("srt-clock-disabled")).toBe(true);

    (diceEl.querySelector(".srt-dice-btn") as HTMLButtonElement).click();
    (counts[0].querySelectorAll("button")[1] as HTMLButtonElement).click();
    (counts[1].querySelectorAll("button")[1] as HTMLButtonElement).click();
    (trackEl.querySelectorAll("button")[2] as HTMLButtonElement).click();
    (clockEl.querySelector(".srt-clock-btn") as HTMLButtonElement).click();
    await vi.runAllTimersAsync();

    expect(vault.process).not.toHaveBeenCalled();
    expect(getContent()).toBe(initial);

    fireContextMenu(trackEl.oncontextmenu);
    const colorMenu = menuItem("Color").submenu as MockMenu;
    menuItem("Red", colorMenu).click?.(new MouseEvent("click"));

    expect(getContent()).toContain("`boxes,red: 1/4`");
    expect(getContent()).not.toContain("`!boxes");
  });

  it("persists locked widget toggling and compound versus rolls in reading view", async () => {
    vi.useFakeTimers();
    const warmup = repeatAlternating(
      [rollValue(1, 6), rollValue(1, 6), rollValue(1, 4)],
      [rollValue(2, 6), rollValue(2, 6), rollValue(2, 4)],
    );
    mockRandomSequence([
      ...warmup,
      rollValue(5, 6),
      rollValue(3, 6),
      rollValue(4, 4),
    ]);

    const { plugin, getContent } = makeReadPlugin({
      content: "Roll `2 + 2d6 + 1d4 >= 14` and locked `!boxes: 1/4`",
    });

    const container = document.createElement("p");
    container.innerHTML =
      "Roll <code>2 + 2d6 + 1d4 >= 14</code> and locked <code>!boxes: 1/4</code>";

    createReadingViewPostProcessor(plugin)(container, {
      sourcePath: "note.md",
      getSectionInfo: () => ({ lineStart: 0, lineEnd: 0 }),
    } as any);

    (container.querySelector(".srt-dice-btn") as HTMLButtonElement).click();
    await vi.runAllTimersAsync();

    expect(getContent()).toMatch(
      /^Roll `2 ?\+ ?2d6 ?\+ ?1?d4 ?>= ?14: 5, 3, 4, 2 \(Pass\)` and locked `!boxes: 1\/4`$/,
    );

    const trackEl = container.querySelector(".srt-track") as HTMLElement;
    fireContextMenu(trackEl.oncontextmenu);
    menuItem("Lock").click?.(new MouseEvent("click"));
    expect(getContent()).toContain("and locked `boxes: 1/4`");
  });

  it("enforces per-widget toggles and immediately re-renders live preview when settings or inlineLocked change", () => {
    vi.useFakeTimers();
    const doc = "`d20: 10` `3` `1/4` `boxes: 1/2` `clock: 1/4` `  ` tail";
    useDocSyntaxNodes();

    const settings = { ...DEFAULT_SETTINGS };
    const { view, plugin } = createLiveView(doc, settings);

    const initialEntries = decorationEntries(plugin);
    expect(initialEntries).toHaveLength(6);

    const unlockedDoms = initialEntries
      .slice(0, 5)
      .map(({ widget }) => widget.toDOM(view));
    expect(unlockedDoms[0].classList.contains("srt-dice-disabled")).toBe(false);
    expect(unlockedDoms[1].classList.contains("srt-count-disabled")).toBe(false);
    expect(unlockedDoms[2].classList.contains("srt-count-disabled")).toBe(false);
    expect(unlockedDoms[3].classList.contains("srt-track-disabled")).toBe(false);
    expect(unlockedDoms[4].classList.contains("srt-clock-disabled")).toBe(false);

    settings.inlineLocked = true;
    view.dispatch({
      selection: EditorSelection.single(doc.length - 1),
      effects: refreshInlineWidgets.of(null),
    });

    const lockedEntries = decorationEntries(plugin);
    expect(lockedEntries).toHaveLength(6);

    for (let idx = 0; idx < 5; idx++) {
      expect(initialEntries[idx].widget.eq(lockedEntries[idx].widget)).toBe(
        false,
      );
    }

    const lockedDoms = lockedEntries
      .slice(0, 5)
      .map(({ widget }) => widget.toDOM(view));
    expect(lockedDoms[0].classList.contains("srt-dice-disabled")).toBe(true);
    expect(lockedDoms[1].classList.contains("srt-count-disabled")).toBe(true);
    expect(lockedDoms[2].classList.contains("srt-count-disabled")).toBe(true);
    expect(lockedDoms[3].classList.contains("srt-track-disabled")).toBe(true);
    expect(lockedDoms[4].classList.contains("srt-clock-disabled")).toBe(true);

    const docBeforeClicks = view.state.doc.toString();
    (lockedDoms[1].querySelectorAll("button")[1] as HTMLButtonElement).click();
    (lockedDoms[2].querySelectorAll("button")[1] as HTMLButtonElement).click();
    (lockedDoms[3].querySelectorAll("button")[1] as HTMLButtonElement).click();
    (lockedDoms[4].querySelector(".srt-clock-btn") as HTMLButtonElement).click();
    expect(view.state.doc.toString()).toBe(docBeforeClicks);

    settings.inlineDice = false;
    view.dispatch({
      selection: EditorSelection.single(doc.length),
      effects: refreshInlineWidgets.of(null),
    });
    expect(decorationEntries(plugin)).toHaveLength(5);

    settings.inlineCount = false;
    view.dispatch({
      selection: EditorSelection.single(doc.length - 1),
      effects: refreshInlineWidgets.of(null),
    });
    expect(decorationEntries(plugin)).toHaveLength(3);

    settings.inlineTrack = false;
    settings.inlineClock = false;
    settings.inlineSpace = false;
    view.dispatch({
      selection: EditorSelection.single(doc.length),
      effects: refreshInlineWidgets.of(null),
    });
    expect(decorationEntries(plugin)).toHaveLength(0);

    settings.inlineDice = true;
    settings.inlineCount = true;
    settings.inlineTrack = true;
    settings.inlineClock = true;
    settings.inlineSpace = true;
    settings.inlineLocked = false;
    view.dispatch({
      selection: EditorSelection.single(doc.length - 1),
      effects: refreshInlineWidgets.of(null),
    });
    const restoredEntries = decorationEntries(plugin);
    expect(restoredEntries).toHaveLength(6);
    expect(
      restoredEntries[1].widget
        .toDOM(view)
        .classList.contains("srt-count-disabled"),
    ).toBe(false);
  });

  it("writes extended dice roll results back to CodeMirror in live preview", async () => {
    vi.useFakeTimers();
    const setA = [2, 6, 4, 5].map((face) => rollValue(face, 6));
    const setB = [1, 3, 2, 4].map((face) => rollValue(face, 6));
    mockRandomSequence([...setA, ...setB]);

    const originalText = "`4d6kh3 >= 15`";
    const view = {
      state: { doc: Text.of([originalText]) },
      dispatch: vi.fn(),
    } as any;
    const widget = new LivePreviewWidget({
      widget: new DiceWidget({ markdown: originalText }),
      range: { from: 0, to: originalText.length },
      markdown: originalText,
      lockedBySettings: false,
      markEveryFifth: true,
    });

    const dom = widget.toDOM(view);
    expect((dom.querySelector(".srt-dice-btn") as HTMLElement).innerText.trim()).toBe("");
    (dom.querySelector(".srt-dice-btn") as HTMLButtonElement).click();
    await vi.runAllTimersAsync();

    expect(view.dispatch).toHaveBeenCalledTimes(1);
    const insert = view.dispatch.mock.calls[0][0].changes[0].insert as string;
    expect(insert).toMatch(/^`4d6kh3 ?>= ?15: (?:[456], ){2}[456] \(Pass\)`$/);
  });
});
