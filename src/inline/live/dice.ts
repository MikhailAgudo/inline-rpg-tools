import { SyntaxNode } from "@lezer/common";
import { EditorView, WidgetType } from "@codemirror/view";
import { DICE_REGEX, DiceWidgetBase } from "../base";
import { focusOnNode, replaceInlineCode } from "./shared";

export { DICE_REGEX };

export class DiceWidget extends WidgetType {
  base: DiceWidgetBase;
  node: SyntaxNode;
  originalText: string;
  locked: boolean;

  constructor(opts: {
    originalNode: SyntaxNode;
    originalText: string;
    locked?: boolean;
  }) {
    super();

    this.base = new DiceWidgetBase(opts);
    this.node = opts.originalNode;
    this.originalText = opts.originalText;
    this.locked = !!opts.locked;
  }

  eq(widget: DiceWidget): boolean {
    const equal =
      this.originalText === widget.originalText &&
      this.locked === widget.locked;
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
    this.base.generateDOM({
      onFocus: () => {
        focusOnNode(view, this.node);
      },
      onChange: () => this.updateDoc(view),
    });

    return this.base.el;
  }
}
