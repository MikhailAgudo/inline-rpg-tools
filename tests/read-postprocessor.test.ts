import { describe, expect, it, vi } from "vitest";
import { TFile } from "obsidian";
import { createReadingViewPostProcessor } from "../src/inline/read";

const makePlugin = (options?: {
  enabled?: boolean;
  file?: unknown;
  content?: string;
  highlight?: boolean;
}) => {
  let content = options?.content ?? "";
  const vault = {
    getAbstractFileByPath: vi.fn(() => options?.file ?? new TFile("note.md")),
    process: vi.fn((_file: unknown, update: (value: string) => string) => {
      content = update(content);
    }),
  };
  return {
    plugin: {
      settings: {
        inlineEnabled: options?.enabled ?? true,
        inlineProgressHighlight: options?.highlight ?? true,
      },
      app: { vault },
    } as any,
    vault,
    getContent: () => content,
  };
};

const makeContext = (lineStart: number | undefined, lineEnd: number | undefined) => ({
  sourcePath: "note.md",
  getSectionInfo: vi.fn(() =>
    lineStart === undefined || lineEnd === undefined
      ? null
      : { lineStart, lineEnd },
  ),
});

describe("reading-view postprocessor", () => {
  it("renders each supported interactive element without an Obsidian app", () => {
    const { plugin } = makePlugin({ highlight: false });
    const container = document.createElement("p");
    container.innerHTML =
      "<code>d6</code> <code>2</code> <code>1/4</code> <code>boxes:1/4</code> <code>clock:1/4</code>";

    createReadingViewPostProcessor(plugin)(container, makeContext(10, 10) as any);

    expect(container.querySelector(".srt-dice")).not.toBeNull();
    expect(container.querySelectorAll(".srt-count")).toHaveLength(2);
    expect(container.querySelector(".srt-track")).not.toBeNull();
    expect(container.querySelector(".srt-track")?.classList.contains("srt-track-highlight")).toBe(
      false,
    );
    expect(container.querySelector(".srt-clock")).not.toBeNull();
    expect(container.querySelectorAll("code")).toHaveLength(0);
  });

  it("does nothing when inline elements are disabled or the source is not a file", () => {
    const disabled = makePlugin({ enabled: false });
    const disabledContainer = document.createElement("p");
    disabledContainer.innerHTML = "<code>2</code>";
    createReadingViewPostProcessor(disabled.plugin)(
      disabledContainer,
      makeContext(0, 0) as any,
    );
    expect(disabledContainer.querySelector("code")).not.toBeNull();
    expect(disabled.vault.getAbstractFileByPath).not.toHaveBeenCalled();

    const missingFile = makePlugin({ file: {} });
    const missingContainer = document.createElement("p");
    missingContainer.innerHTML = "<code>2</code>";
    createReadingViewPostProcessor(missingFile.plugin)(
      missingContainer,
      makeContext(0, 0) as any,
    );
    expect(missingContainer.querySelector("code")).not.toBeNull();
  });

  it("writes a changed value back to the matching inline occurrence", () => {
    const { plugin, getContent, vault } = makePlugin({
      content: "first `2`, then `3`",
    });
    const container = document.createElement("p");
    container.innerHTML = "first <code>2</code>, then <code>3</code>";

    createReadingViewPostProcessor(plugin)(container, makeContext(0, 0) as any);
    const counters = container.querySelectorAll(".srt-count");
    const secondPlus = counters[1].querySelectorAll("button")[1] as HTMLButtonElement;
    secondPlus.click();

    expect(getContent()).toBe("first `2`, then `4`");
    expect(vault.process).toHaveBeenCalledTimes(1);
  });

  it("offsets section lines by a Kanban source-line range", () => {
    const lines = [
      "top",
      "one",
      "two",
      "three",
      "row `3` and `7`",
      "bottom",
    ];
    const { plugin, getContent } = makePlugin({ content: lines.join("\n") });
    const container = document.createElement("p");
    container.dataset.kanbanSourceLineStart = "3";
    container.dataset.kanbanSourceLineEnd = "4";
    container.innerHTML = "row <code>3</code> and <code>7</code>";

    createReadingViewPostProcessor(plugin)(container, makeContext(1, 1) as any);
    const counters = container.querySelectorAll(".srt-count");
    (counters[1].querySelectorAll("button")[1] as HTMLButtonElement).click();

    expect(getContent()).toBe(
      ["top", "one", "two", "three", "row `3` and `8`", "bottom"].join("\n"),
    );
  });

  it("saves to a Kanban card's current lines after the card moved without being drawn again", () => {
    const before = ["top", "one", "two", "three", "row `3` and `7`", "bottom"];
    const { plugin, vault, getContent } = makePlugin({ content: before.join("\n") });
    const container = document.createElement("p");
    container.dataset.kanbanSourceLineStart = "3";
    container.dataset.kanbanSourceLineEnd = "4";
    container.innerHTML = "row <code>3</code> and <code>7</code>";
    createReadingViewPostProcessor(plugin)(container, makeContext(1, 1) as any);

    // A new two-line card above it pushes it down. Kanban Down only updates
    // the card's marks; the widgets stay as they were drawn.
    const after = ["top", "new card", "  more", ...before.slice(1)];
    vault.process(new TFile("note.md"), () => after.join("\n"));
    container.dataset.kanbanSourceLineStart = "5";
    container.dataset.kanbanSourceLineEnd = "6";

    const counters = container.querySelectorAll(".srt-count");
    (counters[1].querySelectorAll("button")[1] as HTMLButtonElement).click();

    expect(getContent()).toBe(
      ["top", "new card", "  more", "one", "two", "three", "row `3` and `8`", "bottom"].join("\n"),
    );
  });
});
