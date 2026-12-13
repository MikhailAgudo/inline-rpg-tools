import { TFile, App } from "obsidian";
import { replaceInFile } from "src/utils/plugin";
import {
  ClockWidgetBase,
  CLOCK_REGEX,
  CLOCK_REGEX_G,
  getWidgetLines,
} from "../base";

export { CLOCK_REGEX };

export class ClockWidget {
  base: ClockWidgetBase;
  app: App;
  file: TFile;
  lineStart: number;
  lineEnd: number;
  index: number;
  /** The element's markdown as last rendered or saved, to find it in the note */
  text: string;

  constructor(opts: {
    app: App;
    file: TFile;
    lineStart: number;
    lineEnd: number;
    index: number;
    originalText: string;
    locked?: boolean;
  }) {
    this.base = new ClockWidgetBase(opts);

    this.app = opts.app;
    this.file = opts.file;
    this.lineStart = opts.lineStart;
    this.lineEnd = opts.lineEnd;
    this.index = opts.index;
    this.text = opts.originalText;
  }

  updateDoc(event: MouseEvent) {
    const [lineStart, lineEnd] = getWidgetLines(this, event);
    const previousText = this.text;
    const newValue = this.base.getText("`");
    // Track the new text right away so a quick second click still finds it
    this.text = newValue;

    void replaceInFile({
      vault: this.app.vault,
      file: this.file,
      regex: CLOCK_REGEX_G,
      lineStart,
      lineEnd,
      newValue,
      replaceIndex: this.index,
      expectedText: previousText,
    }).then((replaced) => {
      if (!replaced && this.text === newValue) this.text = previousText;
    });
  }

  toDOM(): HTMLElement {
    this.base.generateDOM({
      onChange: (event: MouseEvent) => this.updateDoc(event),
    });

    return this.base.el;
  }
}
