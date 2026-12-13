import { Text } from "@codemirror/state";
import { describe, expect, it, vi } from "vitest";
import {
  revealMarkdown,
  getInlineCodeSpan,
  isInlineCodeNode,
  replaceInlineCode,
} from "../src/inline/live/inline-code";

describe("live preview inline-code helpers", () => {
  it.each(["inline-code", "InlineCode", "Block_inline-code", "InlineCodeMark"])(
    "recognizes inline code node name %s",
    (name) => expect(isInlineCodeNode(name)).toBe(true),
  );

  it.each(["formatting", "formatting-inline-code", "paragraph", "CodeBlock"])(
    "ignores non-inline node name %s",
    (name) => expect(isInlineCodeNode(name)).toBe(false),
  );

  it("returns an already wrapped code span unchanged", () => {
    const doc = Text.of(["before `d20` after"]);
    expect(getInlineCodeSpan(doc, 7, 12)).toEqual({
      from: 7,
      to: 12,
      text: "`d20`",
    });
  });

  it("expands an inner syntax-node range to include adjacent backticks", () => {
    const doc = Text.of(["A `value` Z"]);
    expect(getInlineCodeSpan(doc, 3, 8)).toEqual({
      from: 2,
      to: 9,
      text: "`value`",
    });
  });

  it("leaves non-code text untouched when no backtick pair is adjacent", () => {
    const doc = Text.of(["plain text"]);
    expect(getInlineCodeSpan(doc, 2, 7)).toEqual({
      from: 2,
      to: 7,
      text: "ain t",
    });
  });

  it("preserves code-span wrapping when replacing widget text", () => {
    const view = { state: { doc: Text.of(["`3`"]) }, dispatch: vi.fn() } as any;
    const node = { from: 0, to: 3 } as any;
    const getText = vi.fn((wrap = "") => `${wrap}4${wrap}`);

    replaceInlineCode(view, node, getText);

    expect(getText).toHaveBeenCalledWith("`");
    expect(view.dispatch).toHaveBeenCalledWith({
      changes: [{ from: 0, to: 3, insert: "`4`" }],
    });
  });

  it("focuses the end of a source node immediately and after the transition delay", () => {
    vi.useFakeTimers();
    const view = { dispatch: vi.fn() } as any;
    revealMarkdown(view, { to: 12 } as any);

    expect(view.dispatch).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(33);
    expect(view.dispatch).toHaveBeenCalledTimes(2);
    expect(view.dispatch).toHaveBeenLastCalledWith({
      selection: { anchor: 12, head: 12 },
    });
    vi.useRealTimers();
  });
});
