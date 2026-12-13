import { Text } from "@codemirror/state";
import { describe, expect, it, vi } from "vitest";
import { replaceInlineCode } from "../src/inline/live/inline-code";

describe("replaceInlineCode with a stale syntax node", () => {
  it("relocates the widget's code span instead of overwriting other text", () => {
    const lines = ["> **Persuading a Crowd**:", "> `1d100` 6 vs. 7 = White"];
    const doc = Text.of(lines);
    const view = { state: { doc }, dispatch: vi.fn() } as any;
    // Stale node pointing at "ing" in "Persuading"
    const node = { from: 11, to: 16 } as any;

    replaceInlineCode(view, node, (wrap) => `${wrap}1d100: 89${wrap}`, {
      expectedMarkdown: "`1d100`",
    });

    const from = lines[0].length + 1 + 2;
    expect(view.dispatch).toHaveBeenCalledWith({
      changes: [{ from, to: from + 7, insert: "`1d100: 89`" }],
    });
  });

  it("does nothing when the original code span no longer exists", () => {
    const view = { state: { doc: Text.of(["plain text"]) }, dispatch: vi.fn() } as any;
    replaceInlineCode(view, { from: 0, to: 5 } as any, () => "`x`", {
      expectedMarkdown: "`d20`",
    });
    expect(view.dispatch).not.toHaveBeenCalled();
  });
});
