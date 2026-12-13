import { EditorView, WidgetType } from "@codemirror/view";
import { DomOptions } from "../base/types";
import { focusOnNode, replaceInlineCode, SourceRange } from "./shared";

type InteractiveBase = {
  el: HTMLElement;
  getText: (wrap?: string) => string;
  generateDOM: (opts: DomOptions) => void;
};

/**
 * Event handlers look up the widget that currently owns the DOM, so a widget
 * that adopts existing DOM in `updateDOM` receives its clicks.
 */
type Owner = { widget: InteractiveWidget<InteractiveBase> };
const owners = new WeakMap<HTMLElement, Owner>();

/** Shared Live Preview behavior of dice, counters, tracks and clocks */
export abstract class InteractiveWidget<
  TBase extends InteractiveBase,
> extends WidgetType {
  base: TBase;
  /** Plain positions of the inline code; never a syntax node, which would keep old parse trees alive */
  node: SourceRange;
  originalText: string;
  locked: boolean;

  constructor(
    base: TBase,
    opts: { originalNode: SourceRange; originalText: string; locked?: boolean },
  ) {
    super();

    this.base = base;
    this.node = opts.originalNode;
    this.originalText = opts.originalText;
    this.locked = !!opts.locked;
  }

  /** Other options that change how the widget is drawn */
  protected sameOptions(_other: this): boolean {
    return true;
  }

  eq(widget: this): boolean {
    const equal =
      this.originalText === widget.originalText &&
      this.locked === widget.locked &&
      this.sameOptions(widget);
    if (equal) this.node = widget.node;
    return equal;
  }

  updateDoc(view: EditorView) {
    replaceInlineCode(view, this.node, (wrap) => this.base.getText(wrap), {
      originalText: this.originalText,
      dom: this.base.el,
    });
  }

  toDOM(view: EditorView): HTMLElement {
    const owner: Owner = { widget: this };
    this.base.generateDOM({
      onFocus: () => focusOnNode(view, owner.widget.node),
      onChange: () => owner.widget.updateDoc(view),
      doc: view.dom?.ownerDocument,
    });
    owners.set(this.base.el, owner);

    return this.base.el;
  }

  /**
   * A click changes the widget's DOM first and then its markdown, which
   * creates a new widget for the new text. When the existing DOM already shows
   * that text, keep it instead of building the whole widget again.
   */
  updateDOM(dom: HTMLElement): boolean {
    const owner = owners.get(dom);
    if (!owner || owner.widget === this) return false;

    const previous = owner.widget;
    if (previous.constructor !== this.constructor) return false;
    if (previous.locked !== this.locked) return false;
    if (!this.sameOptions(previous as this)) return false;
    if (previous.base.getText("`") !== this.originalText) return false;

    this.base = previous.base as TBase;
    owner.widget = this;
    return true;
  }
}
