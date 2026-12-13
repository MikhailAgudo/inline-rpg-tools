import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EditorSelection, EditorState, Text } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
const { syntaxTreeMock } = vi.hoisted(() => ({ syntaxTreeMock: vi.fn() }));
vi.mock("@codemirror/language", async () => {
  const actual = await vi.importActual<any>("@codemirror/language");
  return { ...actual, syntaxTree: syntaxTreeMock };
});
import { editorLivePreviewField } from "obsidian";
import { refreshInlineWidgets, createLivePreviewExtension } from "../src/inline/live";
import { replaceInlineCode } from "../src/inline/live/inline-code";
import { LivePreviewTabStop } from "../src/inline/live/widgets";
import { CounterWidget, TabStopWidget } from "../src/inline/widgets";

const views: EditorView[] = [];
afterEach(() => {
  views.splice(0).forEach((view) => view.destroy());
  vi.restoreAllMocks();
  vi.useRealTimers();
});

// One tree object per state, like the real parser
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
              enter({ ...node, type: { name: "inline-code" }, node: { ...node } }),
            ),
      });
    }
    return trees.get(state);
  });
});

const createView = (doc: string, settings: any = {}) => {
  const extension = createLivePreviewExtension({
    settings: { inlineEnabled: true, inlineProgressHighlight: true, ...settings },
  } as any);
  const view = new EditorView({
    state: EditorState.create({
      doc,
      selection: EditorSelection.single(doc.length),
      extensions: [editorLivePreviewField, extension],
    }),
    parent: document.body.appendChild(document.createElement("div")),
  });
  views.push(view);
  return { view, plugin: view.plugin(extension) as any };
};

const widgets = (plugin: any) => {
  const found: any[] = [];
  plugin.decorations.between(0, 1e9, (_from: number, _to: number, value: any) => {
    found.push(value.spec.widget);
  });
  return found;
};

describe("live preview performance", () => {
  it("holds plain positions, not syntax nodes", () => {
    const { plugin } = createView("`3` tail");
    expect(Object.keys(widgets(plugin)[0].range).sort()).toEqual(["from", "to"]);
  });

  it("keeps widgets for unchanged elements while typing elsewhere", () => {
    const { view, plugin } = createView("a `3` `d20` `1/4` tail");
    const before = widgets(plugin);

    view.dispatch({
      changes: { from: 1, to: 1, insert: "bc" },
      selection: EditorSelection.single(view.state.doc.length + 2),
    });
    const after = widgets(plugin);

    expect(after).toHaveLength(3);
    after.forEach((widget, index) => expect(widget).toBe(before[index]));
    expect(after[0].range).toEqual({ from: 4, to: 7 });
  });

  it("creates a new widget only for the element that changed", () => {
    const { view, plugin } = createView("`3` `4` tail");
    const before = widgets(plugin);

    view.dispatch({ changes: { from: 1, to: 2, insert: "7" } });
    const after = widgets(plugin);

    expect(after[0]).not.toBe(before[0]);
    expect(after[0].markdown).toBe("`7`");
    expect(after[1]).toBe(before[1]);
  });

  it("patches a counter in place when it is clicked", () => {
    const { view } = createView("`3` tail");
    const counter = () => view.contentDOM.querySelector(".srt-count") as HTMLElement;
    const first = counter();

    (first.querySelectorAll("button")[1] as HTMLButtonElement).click();
    expect(view.state.doc.toString()).toBe("`4` tail");
    expect(counter()).toBe(first);

    // The adopted DOM now acts for the new widget
    (counter().querySelectorAll("button")[1] as HTMLButtonElement).click();
    expect(view.state.doc.toString()).toBe("`5` tail");
    expect(counter()).toBe(first);
  });

  it("rebuilds the DOM when the markdown was edited by hand", () => {
    const { view } = createView("`3` tail");
    const first = view.contentDOM.querySelector(".srt-count");

    view.dispatch({ changes: { from: 1, to: 2, insert: "9" } });

    const next = view.contentDOM.querySelector(".srt-count");
    expect(next).not.toBe(first);
    expect(next?.textContent).toContain("9");
  });
});

describe("settings refresh effect", () => {
  it("ignores setting changes until the refresh effect arrives", () => {
    const settings = { inlineEnabled: true, inlineProgressHighlight: true, inlineDice: true };
    const extension = createLivePreviewExtension({ settings } as any);
    const view = new EditorView({
      state: EditorState.create({
        doc: "`3` `d20` tail",
        selection: EditorSelection.single(14),
        extensions: [editorLivePreviewField, extension],
      }),
      parent: document.body.appendChild(document.createElement("div")),
    });
    views.push(view);
    const plugin = view.plugin(extension) as any;
    expect(widgets(plugin)).toHaveLength(2);

    settings.inlineDice = false;
    view.dispatch({ selection: EditorSelection.single(12) });
    expect(widgets(plugin)).toHaveLength(2);

    view.dispatch({ effects: refreshInlineWidgets.of(null) });
    expect(widgets(plugin)).toHaveLength(1);
  });
});

describe("relocating a stale widget", () => {
  it("searches line by line without copying the whole note", () => {
    const doc = Text.of(["first", "`3` here", "last"]);
    const toString = vi.spyOn(doc, "toString");
    const view = { state: { doc }, dispatch: vi.fn() } as any;

    replaceInlineCode(view, { from: 0, to: 3 }, (wrap) => `${wrap}4${wrap}`, {
      expectedMarkdown: "`3`",
    });

    expect(toString).not.toHaveBeenCalled();
    expect(view.dispatch).toHaveBeenCalledWith({
      changes: [{ from: 6, to: 9, insert: "`4`" }],
    });
  });
});

describe("tab stop measuring", () => {
  it("measures through CodeMirror's measure cycle in Live Preview", () => {
    const requestMeasure = vi.fn();
    const widget = new LivePreviewTabStop({
      range: { from: 0, to: 3 },
      markdown: "` `",
      initialWidth: 0,
      updateInitialWidth: () => undefined,
    });
    widget.toDOM({ requestMeasure, dom: document.createElement("div") } as any);

    expect(requestMeasure).toHaveBeenCalledTimes(1);
    const { read, write } = requestMeasure.mock.calls[0][0];
    Object.defineProperty(widget.widget.el, "offsetLeft", { get: () => 6 });
    write(read());
    expect(widget.widget.width).toBe(24);
  });

  it("does not read the layout of a detached spacer", () => {
    vi.useFakeTimers();
    const space = new TabStopWidget({
      markdown: "` `",
      initialWidth: 0,
      updateInitialWidth: () => undefined,
    });
    let owner: any = document.createElement("span");
    while (owner && !Object.getOwnPropertyDescriptor(owner, "offsetLeft")) {
      owner = Object.getPrototypeOf(owner);
    }
    const offsetLeft = vi.spyOn(owner, "offsetLeft", "get").mockReturnValue(0);
    space.generateDOM({});
    expect(offsetLeft).not.toHaveBeenCalled();
  });
});

describe("popout windows", () => {
  it("creates widgets in the given document", () => {
    const other = document.implementation.createHTMLDocument("popout");
    const counter = new CounterWidget({ markdown: "`3`" });
    counter.generateDOM({ doc: other });
    expect(counter.el.ownerDocument).toBe(other);
  });
});
