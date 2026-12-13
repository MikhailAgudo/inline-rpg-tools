import { afterEach, describe, expect, it, vi } from "vitest";
import { TFile } from "obsidian";
import {
  ClockWidgetBase,
  DICE_REGEX,
  DiceWidgetBase,
  TrackWidgetBase,
  WidthCache,
} from "../src/inline/base";
import { getWidgetLines } from "../src/inline/base/utils";
import { soloToolkitPostprocessor } from "../src/inline/read";
import {
  MAX_DICE_QUANTITY,
  parseDiceFormula,
  rollDiceFormula,
} from "../src/utils/formula";
import { replaceInFile } from "../src/utils/plugin";

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const lastMenu = () => (globalThis as any).__lastObsidianMenu;
const menuItem = (menu: any, title: string) =>
  menu?.items.find((item: any) => item !== "separator" && item.title === title);

describe("fair final dice roll", () => {
  it("keeps a final result equal to the previous one", async () => {
    vi.useFakeTimers();
    // Every roll lands on face 7 of a d20, including the final one
    vi.spyOn(Math, "random").mockReturnValue(6.5 / 20);
    const dice = new DiceWidgetBase({ originalText: "`d20: 7`" });
    const onChange = vi.fn();
    dice.generateDOM({ onChange });

    dice.valueEl.onclick?.(new MouseEvent("click"));
    await vi.runAllTimersAsync();

    expect(dice.value).toBe(7);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("ends on the final roll after the animation frames", async () => {
    vi.useFakeTimers();
    const random = vi.spyOn(Math, "random").mockReturnValue(0.5);
    const dice = new DiceWidgetBase({ originalText: "`d6`" });
    dice.generateDOM({});

    dice.valueEl.onclick?.(new MouseEvent("click"));
    await vi.runAllTimersAsync();
    const calls = random.mock.calls.length;

    // 7 frames: animation frames may re-roll a repeat, the final frame may not
    expect(calls).toBeGreaterThanOrEqual(7);
    expect(dice.value).toBe(4);
  });

  it("lets two dice roll at the same time", async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const first = new DiceWidgetBase({ originalText: "`d6`" });
    const second = new DiceWidgetBase({ originalText: "`d6`" });
    const firstChange = vi.fn();
    const secondChange = vi.fn();
    first.generateDOM({ onChange: firstChange });
    second.generateDOM({ onChange: secondChange });

    first.valueEl.onclick?.(new MouseEvent("click"));
    second.valueEl.onclick?.(new MouseEvent("click"));
    // A second click on a die that is still rolling is ignored
    first.valueEl.onclick?.(new MouseEvent("click"));
    await vi.runAllTimersAsync();

    expect(firstChange).toHaveBeenCalledTimes(1);
    expect(secondChange).toHaveBeenCalledTimes(1);
  });
});

describe("dice pool limits", () => {
  it(`recognizes up to ${MAX_DICE_QUANTITY} dice and ignores larger pools`, () => {
    expect(DICE_REGEX.test("`999d6`")).toBe(true);
    expect(DICE_REGEX.test("`1000d6`")).toBe(false);
    expect(DICE_REGEX.test("`9999999d6`")).toBe(false);
    expect(parseDiceFormula("1000d6")).toBeNull();
  });

  it("does not explode single-sided dice", () => {
    const formula = parseDiceFormula("5d1!");
    expect(formula).not.toBeNull();
    expect(rollDiceFormula(formula!).rolls).toEqual([1, 1, 1, 1, 1]);
  });

  it("takes advantage over a large pool without overflowing the stack", () => {
    const formula = parseDiceFormula("999d6!/a")!;
    const result = rollDiceFormula(formula);
    expect(result.total).toBeGreaterThanOrEqual(1);
    expect(result.total).toBeLessThanOrEqual(6);
  });
});

describe("size decrease", () => {
  it.each([
    ["dice", () => new DiceWidgetBase({ originalText: "`d6`" }), 10],
    ["track", () => new TrackWidgetBase({ originalText: "`boxes:1/4`", highlight: false }), 16],
    ["clock", () => new ClockWidgetBase({ originalText: "`clock:1/4`" }), 10],
  ])("never shrinks a %s below its minimum size", (_name, create, min) => {
    const widget = create() as any;
    const onChange = vi.fn();
    widget.generateDOM({ onChange });

    for (let i = 0; i < 10; i++) {
      (widget.btnEl ?? widget.el).oncontextmenu?.(new MouseEvent("contextmenu"));
      const size = menuItem(lastMenu(), "Size");
      menuItem(size.submenu, "Decrease").click(new MouseEvent("click"));
    }

    expect(widget.size).toBe(min);
    expect(widget.getText("`")).not.toContain(",-");
  });
});

describe("replaceInFile safety", () => {
  const run = async (
    content: string,
    options: Partial<Parameters<typeof replaceInFile>[0]>,
  ) => {
    let current = content;
    const vault = {
      process: vi.fn((_file: unknown, update: (value: string) => string) => {
        current = update(current);
      }),
    };
    const replaced = await replaceInFile({
      vault: vault as any,
      file: {} as any,
      lineStart: 0,
      lineEnd: 0,
      regex: /`\d+`/g,
      newValue: "`9`",
      replaceIndex: 0,
      ...options,
    });
    return { content: current, replaced };
  };

  it("uses the element with the expected text when the index drifted", async () => {
    // `%% `1` %%` is a comment: it is in the source but never rendered
    const result = await run("%% `1` %% `2` `3`", {
      replaceIndex: 1,
      expectedText: "`2`",
    });
    expect(result.content).toBe("%% `1` %% `9` `3`");
    expect(result.replaced).toBe(true);
  });

  it("changes nothing when the expected element is gone", async () => {
    const result = await run("`1` `2`", { replaceIndex: 0, expectedText: "`5`" });
    expect(result.content).toBe("`1` `2`");
    expect(result.replaced).toBe(false);
  });

  it("searches the whole note only for a unique element when lines are unknown", async () => {
    const unique = await run("a\n`1`\n`2`", {
      lineStart: -1,
      lineEnd: -1,
      expectedText: "`2`",
    });
    expect(unique.content).toBe("a\n`1`\n`9`");

    const ambiguous = await run("`2`\n`2`", {
      lineStart: -1,
      lineEnd: -1,
      expectedText: "`2`",
    });
    expect(ambiguous.content).toBe("`2`\n`2`");
    expect(ambiguous.replaced).toBe(false);
  });

  it("ignores line ranges past the end of the note", async () => {
    const result = await run("`1`", { lineStart: 0, lineEnd: 5, replaceIndex: 1 });
    expect(result.content).toBe("`1`");
  });

  it("keeps the regex's own flags", async () => {
    const result = await run("`A`", { regex: /`a`/i, newValue: "`b`" });
    expect(result.content).toBe("`b`");
  });

  it("reports a failed write instead of throwing", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const replaced = await replaceInFile({
      vault: { process: () => Promise.reject(new Error("locked")) } as any,
      file: {} as any,
      lineStart: 0,
      lineEnd: 0,
      regex: /`\d+`/g,
      newValue: "`9`",
      replaceIndex: 0,
    });
    expect(replaced).toBe(false);
  });
});

describe("reading view line lookup", () => {
  it("does not use the active note's lines for a widget from another note", () => {
    const posAtMouse = vi.fn(() => ({ line: 3, ch: 0 }));
    const widget = {
      lineStart: -1,
      lineEnd: -1,
      file: new TFile("embedded.md"),
      app: {
        workspace: {
          getActiveViewOfType: () => ({
            file: new TFile("host.md"),
            editor: { posAtMouse },
          }),
        },
      },
    } as any;

    expect(getWidgetLines(widget, {} as MouseEvent)).toEqual([-1, -1]);
    expect(posAtMouse).not.toHaveBeenCalled();
  });

  it("does not map a click outside the editor through the editor", () => {
    const target = document.createElement("span");
    document.body.appendChild(target);
    const posAtMouse = vi.fn(() => ({ line: 3, ch: 0 }));
    const cm = { dom: document.createElement("div"), posAtDOM: vi.fn() };
    const widget = {
      lineStart: -1,
      lineEnd: -1,
      app: {
        workspace: {
          getActiveViewOfType: () => ({ editor: { cm, posAtMouse } }),
        },
      },
    } as any;

    expect(getWidgetLines(widget, { target } as unknown as MouseEvent)).toEqual([
      -1, -1,
    ]);
    expect(cm.posAtDOM).not.toHaveBeenCalled();
    expect(posAtMouse).not.toHaveBeenCalled();
    target.remove();
  });

  it("saves an embedded widget by its text when its lines are unknown", async () => {
    let content = "intro\n`3`\nend";
    const process = vi.fn((_file: unknown, update: (value: string) => string) => {
      content = update(content);
    });
    const plugin = {
      settings: { inlineCounters: true },
      app: {
        vault: { getAbstractFileByPath: () => new TFile("embedded.md"), process },
        workspace: {
          getActiveViewOfType: () => ({ file: new TFile("host.md"), editor: {} }),
        },
      },
    } as any;
    const container = document.createElement("p");
    container.innerHTML = "<code>3</code>";

    soloToolkitPostprocessor(plugin)(container, {
      sourcePath: "embedded.md",
      getSectionInfo: () => null,
    } as any);
    const plus = container.querySelectorAll("button")[1] as HTMLElement;
    plus.onclick?.(new MouseEvent("click"));
    await Promise.resolve();
    plus.onclick?.(new MouseEvent("click"));
    await Promise.resolve();

    expect(content).toBe("intro\n`5`\nend");
  });

  it("skips fenced code blocks", () => {
    const plugin = {
      settings: { inlineCounters: true },
      app: { vault: { getAbstractFileByPath: () => new TFile("n.md") } },
    } as any;
    const container = document.createElement("div");
    container.innerHTML = "<pre><code>3</code></pre>";

    soloToolkitPostprocessor(plugin)(container, {
      sourcePath: "n.md",
      getSectionInfo: () => ({ lineStart: 0, lineEnd: 2 }),
    } as any);

    expect(container.querySelector("pre code")).not.toBeNull();
  });
});

describe("tab stop width cache", () => {
  it("keeps only the most recent widths", () => {
    const cache = new WidthCache<number>(2);
    cache.set(1, 10);
    cache.set(2, 20);
    cache.set(3, 30);
    expect(cache.size).toBe(2);
    expect(cache.get(1)).toBeUndefined();
    expect(cache.get(3)).toBe(30);
  });
});
