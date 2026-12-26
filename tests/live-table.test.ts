import { EditorState, StateField } from "@codemirror/state";
import { Decoration, EditorView, WidgetType } from "@codemirror/view";
import { TFile } from "obsidian";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createReadingViewPostProcessor } from "../src/inline/read";
import { findCellInRow } from "../src/inline/read/live-table";

/**
 * Stands in for Obsidian's table in Live Preview: a table drawn in place of
 * its markdown, with the plugin's post-processor run on every cell.
 */
class TableWidget extends WidgetType {
  constructor(
    private readonly rows: string[][],
    private readonly drawCell: (
      cellEl: HTMLElement,
      tableEl: HTMLElement,
    ) => void,
  ) {
    super();
  }

  toDOM() {
    const tableEl = document.createElement("div");
    tableEl.className = "cm-embed-block cm-table-widget markdown-rendered";

    const table = tableEl.appendChild(document.createElement("table"));

    for (const cells of this.rows) {
      const rowEl = table.insertRow();

      for (const cell of cells) {
        const wrapperEl = document.createElement("div");
        wrapperEl.className = "table-cell-wrapper";
        wrapperEl.innerHTML = cell.replace(/`([^`]*)`/g, "<code>$1</code>");
        rowEl.insertCell().appendChild(wrapperEl);

        this.drawCell(wrapperEl, tableEl);
      }
    }

    return tableEl;
  }
}

/** Obsidian draws the cells once here, so clicks show what gets saved */
const openNote = (before: string, tableLines: string[], after = "") => {
  const text = [before, ...tableLines, after].join("\n");
  const from = before.length + 1;
  const to = from + tableLines.join("\n").length;

  const process = vi.fn();
  const plugin = {
    settings: { inlineEnabled: true },
    app: {
      vault: {
        getAbstractFileByPath: () => new TFile("note.md"),
        process,
      },
    },
  };
  const postProcess = createReadingViewPostProcessor(plugin as any);

  const rows = tableLines
    .filter((_line, index) => index !== 1)
    .map((line) =>
      line
        .replace(/^\||\|$/g, "")
        .split(/(?<!\\)\|/)
        .map((cell) => cell.trim()),
    );

  const widget = new TableWidget(rows, (cellEl, tableEl) =>
    postProcess(cellEl, {
      sourcePath: "note.md",
      getSectionInfo: () => null,
      containerEl: tableEl,
    } as any),
  );

  const tableField = StateField.define({
    create: () =>
      Decoration.set(
        Decoration.replace({ widget, block: true }).range(from, to),
      ),
    update: (decorations, transaction) => decorations.map(transaction.changes),
    provide: (field) => EditorView.decorations.from(field),
  });

  const view = new EditorView({
    parent: document.body,
    state: EditorState.create({ doc: text, extensions: [tableField] }),
  });
  views.push(view);

  const cell = (row: number, column: number) =>
    view.dom.querySelectorAll("tr")[row].cells[column];

  return { view, process, cell, text: () => view.state.doc.toString() };
};

let views: EditorView[] = [];

beforeEach(() => {
  views = [];
});

afterEach(() => {
  views.forEach((view) => view.destroy());
});

const press = (el: Element, button = 0) => {
  const event = new PointerEvent("pointerdown", {
    bubbles: true,
    cancelable: true,
    button,
  });
  el.dispatchEvent(event);
  return event;
};

describe("elements in a table in Live Preview", () => {
  const TABLE = [
    "| `clock: 1/6` | Clock |",
    "| --- | --- |",
    "| Red | `clock: 1/6` |",
    "| Blue | `clock: 1/6` `3` `clock: 1/6` |",
  ];

  it("saves the clicked element into the editor, not into the file", () => {
    const note = openNote("`clock: 1/6`", TABLE, "`clock: 1/6`");

    note.cell(1, 1).querySelector("button")!.click();

    expect(note.text()).toBe(
      [
        "`clock: 1/6`",
        "| `clock: 1/6` | Clock |",
        "| --- | --- |",
        "| Red | `clock: 2/6` |",
        "| Blue | `clock: 1/6` `3` `clock: 1/6` |",
        "`clock: 1/6`",
      ].join("\n"),
    );
    expect(note.process).not.toHaveBeenCalled();
  });

  it("tells identical elements in one cell apart", () => {
    const note = openNote("", TABLE);

    note.cell(2, 1).querySelectorAll<HTMLElement>(".srt-clock-btn")[1].click();

    expect(note.text()).toContain("| Blue | `clock: 1/6` `3` `clock: 2/6` |");
    expect(note.text()).toContain("| Red | `clock: 1/6` |");
  });

  it("saves elements in the header", () => {
    const note = openNote("Text", TABLE);

    note.cell(0, 0).querySelector("button")!.click();

    expect(note.text()).toContain("| `clock: 2/6` | Clock |");
  });

  it("keeps saving when it is clicked several times", () => {
    const note = openNote("", TABLE);
    const plusEl = note
      .cell(2, 1)
      .querySelectorAll<HTMLElement>(".srt-count button")[1];

    plusEl.click();
    plusEl.click();
    plusEl.click();

    expect(note.text()).toContain("`clock: 1/6` `6` `clock: 1/6`");
  });

  it("changes nothing when the element isn't in its cell anymore", () => {
    const note = openNote("", TABLE);
    const clockEl = note.cell(1, 1).querySelector("button")!;

    const position = note.text().indexOf("Red | `clock") + "Red | ".length;
    note.view.dispatch({
      changes: {
        from: position,
        to: position + "`clock: 1/6`".length,
        insert: "gone",
      },
    });
    const textBefore = note.text();

    clockEl.click();

    expect(note.text()).toBe(textBefore);
    expect(note.process).not.toHaveBeenCalled();
  });

  it("still saves when the table was drawn again during a roll", () => {
    vi.useFakeTimers();

    try {
      const note = openNote("", ["| A |", "| --- |", "| `d6` |"]);
      note.cell(1, 0).querySelector("button")!.click();

      // The table stays, but gets new rows
      note.view.dom.querySelector("table")!.remove();
      vi.runAllTimers();

      expect(note.text()).toMatch(/\| `d6: [1-6]` \|/);
      expect(note.process).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("pressing an element in a table in Live Preview", () => {
  const TABLE = ["| A |", "| --- |", "| `3` `dC` |"];

  it("keeps the cell closed for buttons and cards", () => {
    const note = openNote("", TABLE);

    const plusEl = note.cell(1, 0).querySelector(".srt-count button")!;
    const cardEl = note.cell(1, 0).querySelector(".srt-draw")!;

    expect(press(plusEl).defaultPrevented).toBe(true);
    expect(press(cardEl).defaultPrevented).toBe(true);
  });

  it("lets a click on a counter's number open the cell", () => {
    const note = openNote("", TABLE);
    const numberEl = note.cell(1, 0).querySelector(".srt-count > span")!;

    expect(press(numberEl).defaultPrevented).toBe(false);
  });

  it("leaves the right mouse button and Reading view alone", () => {
    const note = openNote("", TABLE);
    const plusEl = note.cell(1, 0).querySelector(".srt-count button")!;

    expect(press(plusEl, 2).defaultPrevented).toBe(false);

    note.view.dom
      .querySelector(".cm-table-widget")!
      .classList.remove("cm-table-widget");

    expect(press(plusEl).defaultPrevented).toBe(false);
  });
});

describe("findCellInRow", () => {
  const cellText = (row: string, column: number) => {
    const cell = findCellInRow(row, column);
    return cell && row.slice(cell.from, cell.to);
  };

  it.each([
    ["| North | `d20` |", " North ", " `d20` "],
    ["North | `d20`", "North ", " `d20`"],
    ["  | North | `d20`", " North ", " `d20`"],
    ["|| `d20` |", "", " `d20` "],
    ["| [[Note\\|name]] | `d20` |", " [[Note\\|name]] ", " `d20` "],
  ])("splits %s", (row, first, second) => {
    expect(cellText(row, 0)).toBe(first);
    expect(cellText(row, 1)).toBe(second);
  });

  it("returns null for a cell that isn't written in the row", () => {
    expect(findCellInRow("| North |", 3)).toBeNull();
  });
});
