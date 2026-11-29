import { EditorSelection, EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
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
import { soloToolkitExtension } from "../src/inline/live";

type InlineNode = { from: number; to: number; name?: string };
type Candidate = { from: number; to: number; meta: string; kind: string };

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

const createView = (doc: string, selection = EditorSelection.single(doc.length)) => {
  const extension = soloToolkitExtension({
    settings: { inlineCounters: true, inlineProgressHighlight: true },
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

const decorationRanges = (plugin: any) => {
  const ranges: Array<[number, number]> = [];
  plugin.decorations.between(0, Number.MAX_SAFE_INTEGER, (from: number, to: number) => {
    ranges.push([from, to]);
  });
  return ranges;
};

afterEach(() => {
  for (const view of views.splice(0)) view.destroy();
  syntaxTreeMock.mockReset();
});

describe("live preview plugin", () => {
  it("builds one widget decoration for each supported inline code span", () => {
    const doc = "`d20` `3` `1/4` `boxes: 1/2` `clock: 1/4` `  ` `plain`";
    useSyntaxNodes(codeNodes(doc));
    const { plugin } = createView(doc);

    expect(plugin.candidates.map((candidate: Candidate) => candidate.kind)).toEqual([
      "dice",
      "count",
      "countlimit",
      "track",
      "clock",
      "space",
    ]);
    expect(decorationRanges(plugin)).toHaveLength(6);
    expect(plugin.candidates.every((candidate: any) => candidate.decorated)).toBe(
      true,
    );
  });

  it("updates only the widget decorations crossed by selection changes", () => {
    const doc = "`1` `2` `3` `4` `5` tail";
    const nodes = codeNodes(doc);
    useSyntaxNodes(nodes);
    const { view, plugin } = createView(doc);

    expect(decorationRanges(plugin)).toHaveLength(5);

    view.dispatch({
      selection: EditorSelection.single(nodes[1].from, nodes[1].to),
    });
    expect(plugin.candidates.map((candidate: any) => candidate.decorated)).toEqual([
      true,
      false,
      true,
      true,
      true,
    ]);
    expect(decorationRanges(plugin)).toHaveLength(4);

    view.dispatch({
      selection: EditorSelection.single(nodes[1].from, nodes[2].to),
    });
    expect(plugin.candidates.map((candidate: any) => candidate.decorated)).toEqual([
      true,
      false,
      false,
      true,
      true,
    ]);

    view.dispatch({ selection: EditorSelection.single(nodes[4].from + 1) });
    expect(plugin.candidates.map((candidate: any) => candidate.decorated)).toEqual([
      true,
      true,
      true,
      true,
      false,
    ]);
    expect(decorationRanges(plugin)).toHaveLength(4);
  });

  it("uses binary search to return only candidates near selection endpoints", () => {
    const doc = Array.from({ length: 100 }, (_, index) => `\`${index}\``).join(
      " ",
    );
    const nodes = codeNodes(doc);
    useSyntaxNodes(nodes);
    const { plugin } = createView(doc);

    const affected = (plugin as any).getAffectedCandidates(
      EditorSelection.single(0),
      EditorSelection.single(nodes[50].from + 1),
    ) as Candidate[];

    expect(affected).toHaveLength(2);
    expect(affected.map((candidate) => candidate.meta)).toEqual([
      `${nodes[0].from}:${nodes[0].to}:\`0\``,
      `${nodes[50].from}:${nodes[50].to}:\`50\``,
    ]);
  });

  it("restores spacer widths by source span and then by widget order", () => {
    const doc = "`  ` ` ` tail";
    const nodes = codeNodes(doc);
    useSyntaxNodes(nodes);
    const { plugin } = createView(doc);
    const space = plugin.candidates[0];

    const first = (plugin as any).createWidget(space, true, 0);
    first.base.updateInitialWidth(84);

    const sameSpan = (plugin as any).createWidget(space, true, 0);
    expect(sameSpan.base.width).toBe(84);

    const movedSpan = { ...space, meta: `moved:${space.meta}` };
    const restoredByOrder = (plugin as any).createWidget(movedSpan, true, 0);
    expect(restoredByOrder.base.width).toBe(84);

    const unrelatedSpace = (plugin as any).createWidget(movedSpan, true, 1);
    expect(unrelatedSpace.base.width).toBe(0);
  });
});
