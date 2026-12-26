import { EditorState, StateField } from "@codemirror/state";
import { Decoration, EditorView, WidgetType } from "@codemirror/view";
import { TFile } from "obsidian";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createReadingViewPostProcessor } from "../src/inline/read";

type DrawElements = (sectionEl: HTMLElement, containerEl: HTMLElement) => void;

/**
 * Stands in for how Obsidian draws a callout. The first line is the title,
 * with an arrow that folds the callout.
 */
const drawCallout = (lines: string[]): HTMLElement => {
  const fold = lines[0].match(/\[!\w+\]([+-]?)/)?.[1] ?? "";

  const toHtml = (line: string) =>
    line
      .replace(/^> (\[!\w+\][+-]? ?)?/, "")
      .replace(/`([^`]*)`/g, "<code>$1</code>");

  const calloutEl = document.createElement("div");
  calloutEl.className = "callout";
  calloutEl.dataset.calloutFold = fold;
  calloutEl.innerHTML = `
    <div class="callout-title">${toHtml(lines[0])}</div>
    <div class="callout-content">${lines.slice(1).map(toHtml).join("<br>")}</div>
  `;

  if (fold) {
    const foldEl = document.createElement("div");
    foldEl.className = "callout-fold";
    foldEl.onclick = () => calloutEl.classList.toggle("is-collapsed");
    calloutEl.querySelector(".callout-title")!.append(foldEl);
    calloutEl.classList.toggle("is-collapsed", fold === "-");
  }

  return calloutEl;
};

/** Stands in for a callout in Live Preview, drawn in place of its markdown */
class CalloutWidget extends WidgetType {
  constructor(
    private readonly text: string,
    private readonly drawElements: DrawElements,
  ) {
    super();
  }

  eq(other: CalloutWidget) {
    return other.text === this.text;
  }

  toDOM() {
    const containerEl = document.createElement("div");
    containerEl.className = "cm-embed-block cm-callout";

    const sectionEl = containerEl.appendChild(document.createElement("div"));
    sectionEl.append(drawCallout(this.text.split("\n")));
    this.drawElements(sectionEl, containerEl);

    return containerEl;
  }
}

const createPlugin = (process = vi.fn()) => ({
  settings: { inlineEnabled: true },
  app: {
    vault: { getAbstractFileByPath: () => new TFile("note.md"), process },
    workspace: { getActiveViewOfType: () => null },
  },
});

const wait = () => vi.advanceTimersByTime(1000);

let views: EditorView[] = [];

beforeEach(() => {
  vi.useFakeTimers();
  document.body.replaceChildren();
  views = [];
});

afterEach(() => {
  views.forEach((view) => view.destroy());
  vi.useRealTimers();
});

describe("callouts in a note that is being edited", () => {
  /** Every callout in the text is drawn again when its markdown changes */
  const openNote = (text: string) => {
    const process = vi.fn(() => Promise.resolve(""));
    const postProcess = createReadingViewPostProcessor(
      createPlugin(process) as any,
    );

    const drawElements: DrawElements = (sectionEl, containerEl) =>
      postProcess(sectionEl, {
        sourcePath: "note.md",
        getSectionInfo: () => null,
        containerEl,
      } as any);

    const drawCallouts = (state: EditorState) => {
      const callouts = state.doc.toString().matchAll(/^> .*(\n> .*)*/gm);

      return Decoration.set(
        Array.from(callouts, (match) =>
          Decoration.replace({
            widget: new CalloutWidget(match[0], drawElements),
            block: true,
          }).range(match.index, match.index + match[0].length),
        ),
      );
    };

    const calloutField = StateField.define({
      create: drawCallouts,
      update: (_decorations, transaction) => drawCallouts(transaction.state),
      provide: (field) => EditorView.decorations.from(field),
    });

    const view = new EditorView({
      parent: document.body,
      state: EditorState.create({ doc: text, extensions: [calloutField] }),
    });
    views.push(view);

    return {
      view,
      process,
      text: () => view.state.doc.toString(),
      callout: (index = 0) =>
        view.dom.querySelectorAll<HTMLElement>(".callout")[index],
      dice: () => view.dom.querySelectorAll<HTMLElement>(".srt-dice"),
      click: (selector: string, index = 0) =>
        view.dom
          .querySelectorAll(selector)
          [index].querySelector("button")!
          .click(),
    };
  };

  const resultsIn = (code: string) => code.split(": ")[1].split(", ").length;

  it("saves into the editor, not into the file", () => {
    const note = openNote(
      "`clock: 1/6`\n\n> [!note] Title\n> `clock: 1/6`\n> `clock: 1/6`\n\nEnd",
    );

    note.click(".callout .srt-clock", 1);

    expect(note.text()).toBe(
      "`clock: 1/6`\n\n> [!note] Title\n> `clock: 1/6`\n> `clock: 2/6`\n\nEnd",
    );
    expect(note.process).not.toHaveBeenCalled();
  });

  it("changes the right callout when several are the same", () => {
    const callout = "> [!note] Title\n> `clock: 1/6`";
    const note = openNote(`${callout}\n\n${callout}\n\n${callout}`);

    note.click(".srt-clock", 1);

    expect(note.text()).toBe(
      `${callout}\n\n> [!note] Title\n> \`clock: 2/6\`\n\n${callout}`,
    );
  });

  it("follows the callout when lines are added above it", () => {
    const note = openNote("Start\n\n> [!note] Title\n> `clock: 1/6`");

    note.view.dispatch({ changes: { from: 0, insert: "New\n\nlines\n" } });
    note.click(".srt-clock");

    expect(note.text()).toBe(
      "New\n\nlines\nStart\n\n> [!note] Title\n> `clock: 2/6`",
    );
  });

  it("saves every die when identical ones roll at the same time", () => {
    const note = openNote("> [!note] Title\n> `d1`\n> `d1`\n> `d1`\n\n`d1`");

    for (const index of [0, 1, 2]) {
      note.click(".srt-dice", index);
      vi.advanceTimersByTime(100);
    }
    wait();

    expect(note.text()).toBe(
      "> [!note] Title\n> `d1: 1`\n> `d1: 1`\n> `d1: 1`\n\n`d1`",
    );
  });

  it("keeps a die on screen that is still rolling", () => {
    const note = openNote("> [!note] Title\n> `d6` `d6`");

    note.click(".srt-dice", 0);
    vi.advanceTimersByTime(100);
    note.click(".srt-dice", 1);
    const [firstDie, rollingDie] = note.dice();

    // The first one is saved, which draws the callout again
    vi.advanceTimersByTime(250);
    expect(note.text()).toMatch(/`d6: \d` `d6`/);
    expect(note.dice()[0]).not.toBe(firstDie);
    expect(note.dice()[1]).toBe(rollingDie);

    wait();
    expect(note.text()).toMatch(/`d6: \d` `d6: \d`/);
  });

  it("counts every click on two rows in turn", () => {
    const note = openNote("> [!note] Title\n> `d6+: 1`\n> `dC+: K♥`");

    for (let turn = 0; turn < 20; turn++) {
      note.click(".srt-dice-row");
      vi.advanceTimersByTime(130);
      note.click(".srt-draw");
      vi.advanceTimersByTime(70);
    }
    wait();

    const [dice, cards] = note.text().match(/`[^`]+`/g)!;
    expect(resultsIn(dice)).toBe(21);
    expect(resultsIn(cards)).toBe(21);
  });

  it("finds a die in the file when its callout was opened during the roll", () => {
    const note = openNote("> [!note] Title\n> `d1`");

    note.click(".srt-dice");
    note.view.dispatch({ changes: { from: 0, to: 1, insert: "" } });
    wait();

    expect(note.process).toHaveBeenCalledTimes(1);
  });

  it("leaves a callout open that the note says is closed", () => {
    const note = openNote("> [!note]- Title\n> `d6`");
    note.callout().querySelector<HTMLElement>(".callout-fold")!.click();

    note.click(".srt-dice");
    wait();

    expect(note.text()).toMatch(/`d6: \d`/);
    expect(note.callout().classList.contains("is-collapsed")).toBe(false);
  });

  it("leaves a callout closed when a die in its title is rolled", () => {
    const note = openNote("> [!note]+ Title `d6`\n> text");
    note.callout().querySelector<HTMLElement>(".callout-fold")!.click();

    note.click(".srt-dice");
    wait();

    const contentEl = note
      .callout()
      .querySelector<HTMLElement>(".callout-content")!;
    expect(note.text()).toMatch(/`d6: \d`/);
    expect(note.callout().classList.contains("is-collapsed")).toBe(true);
    expect(contentEl.style.display).toBe("none");
  });

  it("follows the note when someone changes the fold mark", () => {
    const note = openNote("> [!note]- Title\n> `d6`");
    note.callout().querySelector<HTMLElement>(".callout-fold")!.click();

    // "[!note]-" becomes "[!note]", and then "[!note]-" again
    note.view.dispatch({ changes: { from: 9, to: 10 } });
    note.view.dispatch({ changes: { from: 9, insert: "-" } });

    expect(note.callout().classList.contains("is-collapsed")).toBe(true);
  });
});

describe("folded callouts in Reading view", () => {
  /** A view that draws a callout, and shows it instead of the last one */
  const openView = () => {
    const postProcess = createReadingViewPostProcessor(createPlugin() as any);
    const containerEl = document.createElement("div");
    document.body.append(containerEl);

    const draw = (lines: string[], lineStart = 0) => {
      const sectionEl = document.createElement("div");
      sectionEl.append(drawCallout(lines));

      postProcess(sectionEl, {
        sourcePath: "note.md",
        containerEl,
        getSectionInfo: () => ({ lineStart, lineEnd: lineStart + 1, text: "" }),
      } as any);

      containerEl.replaceChildren(sectionEl);
      const calloutEl = sectionEl.querySelector<HTMLElement>(".callout")!;

      return {
        isClosed: () => calloutEl.classList.contains("is-collapsed"),
        fold: () =>
          calloutEl.querySelector<HTMLElement>(".callout-fold")!.click(),
      };
    };

    return { containerEl, draw };
  };

  it("stay open when the note is drawn again", () => {
    const { draw } = openView();

    const callout = draw(["> [!note]- Title", "> `d6`"]);
    expect(callout.isClosed()).toBe(true);
    callout.fold();

    expect(draw(["> [!note]- Title", "> `d6: 4`"]).isClosed()).toBe(false);
    expect(draw(["> [!note]- Title", "> `d6: 2`"]).isClosed()).toBe(false);
  });

  it("start closed when the note is opened again", () => {
    const { containerEl, draw } = openView();

    draw(["> [!note]- Title", "> `d6`"]).fold();
    containerEl.replaceChildren();

    expect(draw(["> [!note]- Title", "> `d6`"]).isClosed()).toBe(true);
  });

  it("don't follow another callout", () => {
    const { draw } = openView();

    draw(["> [!note]- Title", "> `d6`"]).fold();

    expect(draw(["> [!note]- Title", "> `d6`"], 8).isClosed()).toBe(true);
  });

  it("follow the note when someone changes the fold mark", () => {
    const { draw } = openView();

    draw(["> [!note]+ Title", "> `d6`"]);

    expect(draw(["> [!note]- Title", "> `d6`"]).isClosed()).toBe(true);
  });
});
