import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EditorSelection, EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";

const { syntaxTreeMock } = vi.hoisted(() => ({ syntaxTreeMock: vi.fn() }));
vi.mock("@codemirror/language", async () => {
  const actual = await vi.importActual<any>("@codemirror/language");
  return { ...actual, syntaxTree: syntaxTreeMock };
});

import { editorLivePreviewField } from "obsidian";
import { createLivePreviewExtension } from "../src/inline/live";
import { identifyInlineElement, INLINE_ELEMENTS } from "../src/inline/registry";
import { ClockWidget, TrackWidget } from "../src/inline/widgets";
import {
  DEFAULT_SETTINGS,
  inlineSettingsSignature,
  upgradeSavedSettings,
} from "../src/settings";

const views: EditorView[] = [];

afterEach(() => {
  views.splice(0).forEach((view) => view.destroy());
  vi.restoreAllMocks();
});

// One syntax tree per editor state, like the real parser
const trees = new WeakMap<EditorState, unknown>();
// The braces matter: Vitest runs a function returned from beforeEach as a
// cleanup step after the test, and mockImplementation returns the mock.
beforeEach(() => {
  syntaxTreeMock.mockImplementation((state: EditorState) => {
    if (!trees.has(state)) {
      const nodes: Array<{ from: number; to: number }> = [];
      const pattern = /`[^`]*`/g;
      const text = state.doc.toString();
      for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
        nodes.push({ from: match.index, to: match.index + match[0].length });
      }
      trees.set(state, {
        iterate: ({ from, to, enter }: any) =>
          nodes
            .filter((node) => node.from <= to && node.to >= from)
            .forEach((node) =>
              enter({
                ...node,
                type: { name: "inline-code" },
                node: { ...node },
              }),
            ),
      });
    }
    return trees.get(state);
  });
});

const createView = (doc: string) => {
  const extension = createLivePreviewExtension({
    settings: { ...DEFAULT_SETTINGS },
  });
  const view = new EditorView({
    state: EditorState.create({
      doc,
      selection: EditorSelection.single(doc.length),
      extensions: [editorLivePreviewField, extension],
    }),
    parent: document.body.appendChild(document.createElement("div")),
  });
  views.push(view);
  return view;
};

const lastMenu = () => (globalThis as any).__lastObsidianMenu;
const menuItem = (menu: any, title: string) =>
  menu.items.find((item: any) => item !== "separator" && item.title === title);
const click = () => new MouseEvent("click");

describe("Live Preview redraws widgets after style changes", () => {
  it("draws a track again after its color changes", () => {
    const view = createView("`boxes: 1/3` tail");
    const before = view.contentDOM.querySelector(".srt-track") as HTMLElement;

    before.oncontextmenu?.(new MouseEvent("contextmenu"));
    const colors = menuItem(lastMenu(), "Color").submenu;
    menuItem(colors, "Red").click(click());

    expect(view.state.doc.toString()).toBe("`boxes,red: 1/3` tail");
    const after = view.contentDOM.querySelector(".srt-track") as HTMLElement;
    expect(after).not.toBe(before);
    expect(after.style.color).toBe("var(--color-red)");
  });

  it("draws a clock again after its size changes", () => {
    const view = createView("`clock: 1/4` tail");
    const before = view.contentDOM.querySelector(
      ".srt-clock-btn",
    ) as HTMLElement;

    before.oncontextmenu?.(new MouseEvent("contextmenu"));
    const sizes = menuItem(lastMenu(), "Size").submenu;
    menuItem(sizes, "Large").click(click());

    expect(view.state.doc.toString()).toBe("`clock,44: 1/4` tail");
    const svg = view.contentDOM.querySelector(".srt-clock-svg") as SVGElement;
    expect(svg.getAttribute("width")).toBe("44");
  });

  it("draws a track again after its shape changes", () => {
    const view = createView("`boxes: 1/3` tail");
    const track = view.contentDOM.querySelector(".srt-track") as HTMLElement;

    track.oncontextmenu?.(new MouseEvent("contextmenu"));
    const shapes = menuItem(lastMenu(), "Shape").submenu;
    menuItem(shapes, "Circle").click(click());

    expect(view.state.doc.toString()).toBe("`circles: 1/3` tail");
    expect(view.contentDOM.querySelectorAll(".srt-track-circles")).toHaveLength(
      3,
    );
  });

  it("turns a limited counter into a clock", () => {
    const view = createView("`2/4` tail");
    const value = view.contentDOM.querySelector(
      ".srt-count span",
    ) as HTMLElement;

    value.oncontextmenu?.(new MouseEvent("contextmenu"));
    menuItem(lastMenu(), "Make clock").click(click());

    expect(view.state.doc.toString()).toBe("`clock: 2/4` tail");
    expect(view.contentDOM.querySelector(".srt-count")).toBeNull();
    expect(view.contentDOM.querySelector(".srt-clock")).not.toBeNull();
  });

  it("shows the dice formula after turning on Show dice", () => {
    const view = createView("`d20: 5` tail");
    const dice = view.contentDOM.querySelector(".srt-dice") as HTMLElement;

    dice.oncontextmenu?.(new MouseEvent("contextmenu"));
    menuItem(lastMenu(), "Show dice").click(click());

    expect(view.state.doc.toString()).toBe("`d20,show: 5` tail");
    expect(view.contentDOM.querySelector(".srt-dice-size")?.textContent).toBe(
      "d20 = ",
    );
  });

  it("still patches the DOM in place when only the value changes", () => {
    const view = createView("`clock: 1/4` tail");
    const before = view.contentDOM.querySelector(".srt-clock");

    (view.contentDOM.querySelector(".srt-clock-btn") as HTMLElement).click();

    expect(view.state.doc.toString()).toBe("`clock: 2/4` tail");
    expect(view.contentDOM.querySelector(".srt-clock")).toBe(before);
  });
});

describe("settings saved by older versions", () => {
  it("moves the old master switch to its new name", () => {
    expect(upgradeSavedSettings({ inlineCounters: false } as any)).toEqual({
      inlineEnabled: false,
    });
  });

  it("keeps the new name when both are present", () => {
    expect(
      upgradeSavedSettings({
        inlineCounters: false,
        inlineEnabled: true,
      } as any),
    ).toEqual({ inlineEnabled: true });
  });

  it("handles a missing settings file", () => {
    expect(upgradeSavedSettings(null)).toEqual({});
    expect(upgradeSavedSettings(undefined)).toEqual({});
  });

  it("includes every setting in the settings signature but the tab stop width", () => {
    const base = inlineSettingsSignature(DEFAULT_SETTINGS);

    // The tab stop width reaches the styles through a CSS variable, so
    // changing it doesn't need the widgets to be drawn again
    const { inlineTabStopWidth, ...widgetSettings } = DEFAULT_SETTINGS;
    expect(
      inlineSettingsSignature({
        ...widgetSettings,
        inlineTabStopWidth: inlineTabStopWidth + 20,
      }),
    ).toBe(base);

    for (const key of Object.keys(widgetSettings) as Array<
      keyof typeof widgetSettings
    >) {
      const changed = { ...DEFAULT_SETTINGS, [key]: !DEFAULT_SETTINGS[key] };
      expect(inlineSettingsSignature(changed)).not.toBe(base);
    }
  });
});

describe("element registry", () => {
  it.each([
    ["`d20`", "dice"],
    ["`3`", "counter"],
    ["`3/10`", "limitedCounter"],
    ["`boxes: 2/5`", "track"],
    ["`clock: 2/6`", "clock"],
    ["`  `", "tabStop"],
  ])("identifies %s as a %s", (markdown, type) => {
    expect(identifyInlineElement(markdown, DEFAULT_SETTINGS)?.type).toBe(type);
  });

  it("ignores inline code that isn't an element, and turned-off types", () => {
    expect(identifyInlineElement("`plain`", DEFAULT_SETTINGS)).toBeUndefined();
    expect(
      identifyInlineElement("`d20`", {
        ...DEFAULT_SETTINGS,
        inlineDice: false,
      }),
    ).toBeUndefined();
    expect(
      identifyInlineElement("`3`", {
        ...DEFAULT_SETTINGS,
        inlineEnabled: false,
      }),
    ).toBeUndefined();
  });

  it("gives every interactive element a search pattern for saving", () => {
    for (const definition of INLINE_ELEMENTS) {
      if (definition.type === "tabStop") continue;
      expect(definition.searchRegex.flags).toContain("g");
    }
  });
});

describe("style parameters", () => {
  it("reads mixed , and | separators on tracks and clocks", () => {
    const track = new TrackWidget({
      markdown: "`boxes|red,30: 1/5`",
      markEveryFifth: false,
    });
    expect(track.color).toBe("red");
    expect(track.size).toBe(30);

    const clock = new ClockWidget({ markdown: "`clock|blue,60: 1/4`" });
    expect(clock.color).toBe("blue");
    expect(clock.size).toBe(60);
  });

  it("marks Default as the track color when none is set", () => {
    const track = new TrackWidget({
      markdown: "`boxes: 1/5`",
      markEveryFifth: false,
    });
    track.generateDOM({});
    track.el.oncontextmenu?.(new MouseEvent("contextmenu"));

    const colors = menuItem(lastMenu(), "Color").submenu;
    expect(menuItem(colors, "Default").checked).toBe(true);
  });
});
