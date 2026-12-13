import { describe, expect, it, vi } from "vitest";
import { getWidgetLines } from "../src/inline/read/source-lines";
import { replaceInFile } from "../src/utils/replace-in-file";

describe("replaceInFile", () => {
  const replace = (options: {
    content: string;
    lineStart: number;
    lineEnd: number;
    regex: RegExp;
    replaceIndex: number;
    newValue: string;
  }) => {
    let content = options.content;
    const file = {} as any;
    const vault = {
      process: vi.fn((_file: unknown, update: (value: string) => string) => {
        content = update(content);
      }),
    };

    replaceInFile({
      vault: vault as any,
      file,
      lineStart: options.lineStart,
      lineEnd: options.lineEnd,
      regex: options.regex,
      newValue: options.newValue,
      replaceIndex: options.replaceIndex,
    });
    return { content, process: vault.process };
  };

  it("replaces the indexed match on the indexed lines and preserves other text", () => {
    const result = replace({
      content: "first `1` then `2`\nnext `3`\noutside `4`",
      lineStart: 0,
      lineEnd: 1,
      regex: /`\d+`/g,
      newValue: "`9`",
      replaceIndex: 2,
    });
    expect(result.content).toBe("first `1` then `2`\nnext `9`\noutside `4`");
  });

  it("treats lineEnd as inclusive and leaves unmatched indexes unchanged", () => {
    const result = replace({
      content: "`1`\n`2`\n`3`",
      lineStart: 1,
      lineEnd: 1,
      regex: /`\d+`/g,
      newValue: "`8`",
      replaceIndex: 1,
    });
    expect(result.content).toBe("`1`\n`2`\n`3`");
  });

  it("does not process a file when either line boundary is unknown", () => {
    const result = replace({
      content: "`1`",
      lineStart: -1,
      lineEnd: 0,
      regex: /`\d+`/g,
      newValue: "`8`",
      replaceIndex: 0,
    });
    expect(result.content).toBe("`1`");
    expect(result.process).not.toHaveBeenCalled();
  });
});

describe("getWidgetLines", () => {
  it("uses a known source range without asking the editor", () => {
    const widget = {
      lineStart: 4,
      lineEnd: 8,
      app: { workspace: { getActiveViewOfType: vi.fn() } },
    } as any;
    expect(getWidgetLines(widget, {} as MouseEvent)).toEqual([4, 8]);
    expect(widget.app.workspace.getActiveViewOfType).not.toHaveBeenCalled();
  });

  it("returns an unknown range when there is no active Markdown view", () => {
    const widget = {
      lineStart: -1,
      lineEnd: -1,
      app: { workspace: { getActiveViewOfType: () => null } },
    } as any;
    expect(getWidgetLines(widget, {} as MouseEvent)).toEqual([-1, -1]);
  });

  it("expands a callout target to its contiguous quote lines", () => {
    const lines = [
      "before",
      "> [!note]",
      "> first body line",
      "> second body line",
      "> [!warning]",
      "> separate callout",
      "after",
    ];
    const target = document.createElement("span");
    const callout = document.createElement("div");
    callout.className = "callout";
    callout.appendChild(target);
    document.body.appendChild(callout);

    const widget = {
      lineStart: -1,
      lineEnd: -1,
      app: {
        workspace: {
          getActiveViewOfType: () => ({
            editor: {
              posAtMouse: () => ({ line: 2, ch: 0 }),
              lineCount: () => lines.length,
              getLine: (line: number) => lines[line],
            },
          }),
        },
      },
    } as any;

    // A mouse event has a position on screen; step 3 needs one
    const click = { target, clientX: 10, clientY: 20 } as unknown as MouseEvent;

    expect(getWidgetLines(widget, click)).toEqual([1, 3]);
    callout.remove();
  });

  it("maps callout DOM with CodeMirror posAtDOM and stops at the next callout", () => {
    const lines = [
      "before",
      "> [!note]",
      "> first body line",
      "> second body line",
      "> [!warning]",
      "> separate callout",
      "after",
    ];
    const callout = document.createElement("div");
    callout.className = "callout";
    const target = document.createElement("span");
    callout.appendChild(target);
    document.body.appendChild(callout);

    const posAtDOM = vi.fn(() => 20);
    const posAtMouse = vi.fn(() => ({ line: 0, ch: 0 }));
    const cm = {
      posAtDOM,
      state: {
        doc: {
          lines: lines.length,
          lineAt: () => ({ number: 3 }),
          line: (number: number) => ({ text: lines[number - 1] }),
        },
      },
    };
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
      1,
      3,
    ]);
    expect(posAtDOM).toHaveBeenCalledWith(callout);
    expect(posAtMouse).not.toHaveBeenCalled();
    callout.remove();
  });

  it("uses posAtDOM for list blocks before falling back to the mouse position", () => {
    const listItem = document.createElement("li");
    const target = document.createElement("span");
    listItem.appendChild(target);
    document.body.appendChild(listItem);

    const posAtDOM = vi.fn(() => 42);
    const posAtMouse = vi.fn(() => ({ line: 1, ch: 0 }));
    const widget = {
      lineStart: -1,
      lineEnd: -1,
      app: {
        workspace: {
          getActiveViewOfType: () => ({
            editor: {
              cm: {
                posAtDOM,
                state: { doc: { lineAt: () => ({ number: 5 }) } },
              },
              posAtMouse,
            },
          }),
        },
      },
    } as any;

    expect(getWidgetLines(widget, { target } as unknown as MouseEvent)).toEqual([
      4,
      4,
    ]);
    expect(posAtDOM).toHaveBeenCalledWith(listItem);
    expect(posAtMouse).not.toHaveBeenCalled();
    listItem.remove();
  });
});
