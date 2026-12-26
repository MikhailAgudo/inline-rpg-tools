/**
 * A widget in Reading view, which saves its changes into the note's file.
 *
 * Reading view has no editor to type into, so a change is written to the
 * file with `replaceInFile`. To find the element in the file, the widget
 * remembers the lines of its section and its place among the elements of
 * its type in that section ("the 2nd counter in lines 4 to 6").
 *
 * The one exception: a table in a note that is being edited. Its elements are
 * Reading view widgets too, but they save into the editor (see live-table.ts).
 */

import { App, TFile } from "obsidian";
import { replaceInFile } from "../../utils/replace-in-file";
import { InteractiveWidget } from "../widgets/interactive-widget";
import { ClickOrKeyEvent } from "../widgets/types";
import {
  keepTableCellClosed,
  LiveTableCell,
  replaceInLiveTable,
} from "./live-table";
import { getWidgetLines } from "./source-lines";

export type ReadingViewWidgetOptions = {
  /** The dice, counter, track or clock to show */
  widget: InteractiveWidget;

  app: App;
  file: TFile;

  /**
   * First and last line of the element's section, or -1 when unknown.
   * Asked each time the widget saves, since a Kanban card's lines can move
   * while the card stays on screen.
   */
  sectionLines: () => { lineStart: number; lineEnd: number };

  /** The table cell it is in, only in a note that is being edited */
  liveTableCell: LiveTableCell | null;

  /** Its place among the elements of its type in the section, from 0 */
  index: number;

  /** Finds every element of its type in a line (see the registry) */
  searchRegex: RegExp;

  /** Its inline code: "`3/10`" */
  markdown: string;
};

export class ReadingViewWidget {
  widget: InteractiveWidget;
  app: App;
  file: TFile;
  liveTableCell: LiveTableCell | null;
  index: number;
  searchRegex: RegExp;

  /** The element's markdown as last drawn or saved, to find it in the note */
  markdown: string;

  private sectionLines: () => { lineStart: number; lineEnd: number };

  constructor(options: ReadingViewWidgetOptions) {
    this.widget = options.widget;
    this.app = options.app;
    this.file = options.file;
    this.liveTableCell = options.liveTableCell;
    this.sectionLines = options.sectionLines;
    this.index = options.index;
    this.searchRegex = options.searchRegex;
    this.markdown = options.markdown;
  }

  /** First line of the element's section now, or -1 when unknown */
  get lineStart(): number {
    return this.sectionLines().lineStart;
  }

  /** Last line of the element's section now, or -1 when unknown */
  get lineEnd(): number {
    return this.sectionLines().lineEnd;
  }

  /** The widget's element (also used to find its lines) */
  get el(): HTMLElement {
    return this.widget.el;
  }

  /** Write the widget's new state into the note */
  saveToNote(event?: ClickOrKeyEvent) {
    if (this.liveTableCell) {
      this.saveToEditor(this.liveTableCell);
    } else {
      this.saveToFile(event);
    }
  }

  private saveToEditor(cell: LiveTableCell) {
    const newMarkdown = this.widget.toMarkdown("`");

    const wasSaved = replaceInLiveTable({
      cell,
      regex: this.searchRegex,
      replaceIndex: this.index,
      expectedText: this.markdown,
      newValue: newMarkdown,
    });

    if (wasSaved) {
      this.markdown = newMarkdown;
    }
  }

  private saveToFile(event?: ClickOrKeyEvent) {
    const [lineStart, lineEnd] = getWidgetLines(this, event);
    const previousMarkdown = this.markdown;
    const newMarkdown = this.widget.toMarkdown("`");

    // Remember the new text right away, so a quick second click finds it
    this.markdown = newMarkdown;

    void replaceInFile({
      vault: this.app.vault,
      file: this.file,
      regex: this.searchRegex,
      lineStart,
      lineEnd,
      newValue: newMarkdown,
      replaceIndex: this.index,
      expectedText: previousMarkdown,
    }).then((wasSaved) => {
      // Not saved, so the note still has the old text. (Unless another
      // click changed the markdown again in the meantime.)
      if (!wasSaved && this.markdown === newMarkdown) {
        this.markdown = previousMarkdown;
      }
    });
  }

  toDOM(): HTMLElement {
    this.widget.generateDOM({
      onChange: (event) => this.saveToNote(event),
    });

    this.widget.el.addEventListener("pointerdown", keepTableCellClosed);

    return this.widget.el;
  }
}
