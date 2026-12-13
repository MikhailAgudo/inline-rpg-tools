import { EditorSelection, EditorState } from "@codemirror/state";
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

import { editorLivePreviewField } from "obsidian";
import { createLivePreviewExtension } from "../src/inline/live";

type InlineNode = { from: number; to: number; name?: string };
type DecorationEntry = { from: number; to: number; widget: WidgetType };

const views: EditorView[] = [];

const codeNodes = (doc: string): InlineNode[] => {
  const nodes: InlineNode[] = [];
  const codeSpan = /`[^`]*`/g;
  let match: RegExpExecArray | null;
  while ((match = codeSpan.exec(doc))) {
    nodes.push({ from: match.index, to: match.index + match[0].length });
  }
  return nodes;
};

const useSyntaxNodes = (nodes: InlineNode[]) => {
  syntaxTreeMock.mockImplementation(() => ({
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
  }));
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

const createView = (doc: string, selection = EditorSelection.single(doc.length)) => {
  const extension = createLivePreviewExtension({
    settings: { inlineEnabled: true, inlineProgressHighlight: true },
  } as any);
  const state = EditorState.create({
    doc,
    selection,
    extensions: [editorLivePreviewField, extension],
  });
  const parent = document.createElement("div");
  document.body.appendChild(parent);
  const view = new EditorView({ state, parent });
  views.push(view);
  return { view, plugin: view.plugin(extension) as any };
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

const decorationRanges = (plugin: any): Array<[number, number]> =>
  decorationEntries(plugin).map(({ from, to }) => [from, to]);

afterEach(() => {
  for (const view of views.splice(0)) {
    const parent = view.dom.parentElement;
    view.destroy();
    parent?.remove();
  }
  vi.useRealTimers();
  syntaxTreeMock.mockReset();
});

describe("live preview plugin", () => {
  it("builds one widget decoration for each supported inline code span", () => {
    vi.useFakeTimers();
    const doc = "`d20` `3` `1/4` `boxes: 1/2` `clock: 1/4` `  ` `plain`";
    const nodes = codeNodes(doc);
    useSyntaxNodes(nodes);
    const { view, plugin } = createView(doc);

    const entries = decorationEntries(plugin);
    expect(entries.map(({ from, to }) => [from, to])).toEqual(
      nodes.slice(0, 6).map(({ from, to }) => [from, to]),
    );

    const rendered = entries.map(({ widget }) => widget.toDOM(view));
    expect(rendered[0].classList.contains("srt-dice")).toBe(true);
    expect(rendered[1].classList.contains("srt-count")).toBe(true);
    expect(rendered[1].querySelector("span")?.innerText).toBe("3");
    expect(rendered[2].classList.contains("srt-count")).toBe(true);
    expect(rendered[2].querySelector("span")?.innerText).toBe("1 / 4");
    expect(rendered[3].classList.contains("srt-track")).toBe(true);
    expect(rendered[4].classList.contains("srt-clock")).toBe(true);
    expect(rendered[5].classList.contains("srt-space")).toBe(true);
  });

  it("updates only the widget decorations crossed by selection changes", () => {
    const doc = "`1` `2` `3` `4` `5` tail";
    const nodes = codeNodes(doc);
    useSyntaxNodes(nodes);
    const { view, plugin } = createView(doc);
    const rangeOf = (node: InlineNode): [number, number] => [node.from, node.to];

    expect(decorationRanges(plugin)).toEqual(nodes.map(rangeOf));

    view.dispatch({
      selection: EditorSelection.single(nodes[1].from, nodes[1].to),
    });
    expect(decorationRanges(plugin)).toEqual(
      [nodes[0], nodes[2], nodes[3], nodes[4]].map(rangeOf),
    );

    view.dispatch({
      selection: EditorSelection.single(nodes[1].from, nodes[2].to),
    });
    expect(decorationRanges(plugin)).toEqual(
      [nodes[0], nodes[3], nodes[4]].map(rangeOf),
    );

    view.dispatch({ selection: EditorSelection.single(nodes[4].from + 1) });
    expect(decorationRanges(plugin)).toEqual(
      [nodes[0], nodes[1], nodes[2], nodes[3]].map(rangeOf),
    );
  });

  it("updates decorations across a large document on selection changes without reparsing the syntax tree", () => {
    const doc = Array.from({ length: 100 }, (_, index) => `\`${index}\``).join(
      " ",
    );
    const nodes = codeNodes(doc);
    useSyntaxNodes(nodes);
    const { view, plugin } = createView(doc, EditorSelection.single(0));

    const initialTreeCalls = syntaxTreeMock.mock.calls.length;
    expect(decorationRanges(plugin)).toHaveLength(99);
    expect(decorationRanges(plugin)).not.toContainEqual([
      nodes[0].from,
      nodes[0].to,
    ]);

    view.dispatch({
      selection: EditorSelection.single(nodes[50].from + 1),
    });

    const ranges = decorationRanges(plugin);
    expect(ranges).toHaveLength(99);
    expect(ranges).toContainEqual([nodes[0].from, nodes[0].to]);
    expect(ranges).not.toContainEqual([nodes[50].from, nodes[50].to]);
    expect(syntaxTreeMock).toHaveBeenCalledTimes(initialTreeCalls);
  });

  it("restores spacer widths by source span and then by widget order", () => {
    vi.useFakeTimers();
    const doc = "`  ` ` ` tail";
    useDocSyntaxNodes();
    const { view, plugin } = createView(doc);

    const initialSpacers = decorationEntries(plugin).map(
      ({ widget }) => widget as any,
    );
    expect(initialSpacers).toHaveLength(2);
    initialSpacers[0].widget.width = 84;
    initialSpacers[0].widget.updateInitialWidth(84);

    view.dispatch({
      changes: { from: doc.length, to: doc.length, insert: "!" },
      selection: EditorSelection.single(doc.length + 1),
    });
    const sameSpanSpacers = decorationEntries(plugin).map(
      ({ widget }) => widget as any,
    );
    expect(sameSpanSpacers[0].widget.width).toBe(84);
    expect(sameSpanSpacers[1].widget.width).toBe(0);

    view.dispatch({
      changes: { from: 0, to: 0, insert: "x " },
      selection: EditorSelection.single(view.state.doc.length + 2),
    });
    const movedSpacers = decorationEntries(plugin).map(
      ({ widget }) => widget as any,
    );
    expect(movedSpacers[0].widget.width).toBe(84);
    expect(movedSpacers[1].widget.width).toBe(0);
  });
});
