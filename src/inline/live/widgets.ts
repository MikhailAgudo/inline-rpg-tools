/**
 * The CodeMirror widgets of Live Preview.
 *
 * CodeMirror draws "widgets" in place of parts of the document: here, in
 * place of our inline code. `LivePreviewWidget` shows one of our interactive
 * widgets (dice, counter, ...) and writes its changes straight into the
 * editor. `LivePreviewTabStop` does the same for tab stops.
 */

import { EditorView, WidgetType } from "@codemirror/view";
import { InteractiveWidget } from "../widgets/interactive-widget";
import { TabStopWidget } from "../widgets/tab-stop";
import { replaceInlineCode, revealMarkdown, SourceRange } from "./inline-code";

/**
 * Which LivePreviewWidget a piece of DOM belongs to.
 *
 * The click handlers go through this record instead of a fixed widget,
 * because `updateDOM` can hand existing DOM over to a newer widget, which
 * should then receive the clicks.
 */
type DomOwner = { widget: LivePreviewWidget };
const domOwners = new WeakMap<HTMLElement, DomOwner>();

export type LivePreviewWidgetOptions = {
  /** The dice, counter, track or clock to show */
  widget: InteractiveWidget;

  /** Where its inline code is in the document */
  range: SourceRange;

  /** Its inline code: "`3/10`" */
  markdown: string;

  /** Settings the widget was drawn with; a change means drawing it again */
  lockedBySettings: boolean;
  markEveryFifth: boolean;
};

export class LivePreviewWidget extends WidgetType {
  widget: InteractiveWidget;
  range: SourceRange;
  markdown: string;
  lockedBySettings: boolean;
  markEveryFifth: boolean;

  constructor(options: LivePreviewWidgetOptions) {
    super();

    this.widget = options.widget;
    this.range = options.range;
    this.markdown = options.markdown;
    this.lockedBySettings = options.lockedBySettings;
    this.markEveryFifth = options.markEveryFifth;
  }

  /**
   * CodeMirror calls this on the widget on screen with its replacement.
   * When they are equal, the existing DOM stays as it is.
   */
  eq(other: LivePreviewWidget): boolean {
    const isSame =
      this.markdown === other.markdown &&
      this.lockedBySettings === other.lockedBySettings &&
      this.markEveryFifth === other.markEveryFifth;

    // The element may have moved: the DOM on screen still belongs to this
    // widget, so it needs the new position
    if (isSame) {
      this.range = other.range;
    }

    return isSame;
  }

  /** Write the widget's new state into the document */
  saveToDocument(view: EditorView) {
    replaceInlineCode(
      view,
      this.range,
      (wrap) => this.widget.toMarkdown(wrap),
      {
        expectedMarkdown: this.markdown,
        dom: this.widget.el,
      },
    );
  }

  toDOM(view: EditorView): HTMLElement {
    const owner: DomOwner = { widget: this };

    this.widget.generateDOM({
      onFocus: () => revealMarkdown(view, owner.widget.range),
      onChange: () => owner.widget.saveToDocument(view),
      doc: view.dom?.ownerDocument,
    });

    // The DOM was just drawn from scratch, so it is up to date
    this.widget.needsRedraw = false;

    domOwners.set(this.widget.el, owner);

    return this.widget.el;
  }

  /**
   * A click first updates the widget's DOM and then its markdown. The new
   * markdown makes a new widget, and CodeMirror asks it whether it can take
   * over the existing DOM instead of drawing everything again. It can when
   * that DOM already shows exactly the new markdown.
   */
  updateDOM(dom: HTMLElement): boolean {
    const owner = domOwners.get(dom);
    if (!owner || owner.widget === this) {
      return false;
    }

    const previous = owner.widget;

    const canTakeOver =
      // The same kind of widget (a counter can't take over a clock's DOM)
      previous.widget.constructor === this.widget.constructor &&
      // Drawn with the same settings
      previous.lockedBySettings === this.lockedBySettings &&
      previous.markEveryFifth === this.markEveryFifth &&
      // Nothing changed that the old DOM can't show (color, size, ...)
      !previous.widget.needsRedraw &&
      // And the old DOM shows the new markdown
      previous.widget.toMarkdown("`") === this.markdown;

    if (!canTakeOver) {
      return false;
    }

    // Keep the widget that drew the DOM, and send its clicks to this one
    this.widget = previous.widget;
    owner.widget = this;

    return true;
  }
}

export type LivePreviewTabStopOptions = {
  range: SourceRange;
  markdown: string;
  initialWidth: number;
  updateInitialWidth: (width: number) => void;
};

export class LivePreviewTabStop extends WidgetType {
  widget: TabStopWidget;
  range: SourceRange;
  markdown: string;

  constructor(options: LivePreviewTabStopOptions) {
    super();

    this.widget = new TabStopWidget({
      markdown: options.markdown,
      initialWidth: options.initialWidth,
      updateInitialWidth: options.updateInitialWidth,
    });
    this.range = options.range;
    this.markdown = options.markdown;
  }

  /** See LivePreviewWidget.eq */
  eq(other: LivePreviewTabStop): boolean {
    const isSame = this.markdown === other.markdown;

    if (isSame) {
      this.range = other.range;
    }

    return isSame;
  }

  toDOM(view: EditorView): HTMLElement {
    this.widget.generateDOM({
      onFocus: () => revealMarkdown(view, this.range),
      doc: view.dom?.ownerDocument,

      // Measure in CodeMirror's measure phase, instead of forcing the
      // browser to lay out the page right now
      schedule: (read, write) => view.requestMeasure({ read, write }),
    });

    return this.widget.el;
  }
}
