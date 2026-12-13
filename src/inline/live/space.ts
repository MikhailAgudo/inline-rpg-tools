import { EditorView, WidgetType } from "@codemirror/view";
import { SpaceWidgetBase, SPACE_REGEX } from "../base";
import { focusOnNode, SourceRange } from "./shared";

export { SPACE_REGEX };

export class SpaceWidget extends WidgetType {
  base: SpaceWidgetBase;
  /** Plain positions of the inline code; never a syntax node */
  node: SourceRange;
  originalText: string;

  constructor(opts: {
    originalNode: SourceRange;
    originalText: string;
    initialWidth: number;
    updateInitialWidth: (width: number) => void;
  }) {
    super();

    this.base = new SpaceWidgetBase(opts);
    this.node = opts.originalNode;
    this.originalText = opts.originalText;
  }

  eq(widget: SpaceWidget): boolean {
    const equal = this.originalText === widget.originalText;
    if (equal) this.node = widget.node;
    return equal;
  }

  toDOM(view: EditorView): HTMLElement {
    this.base.generateDOM({
      onFocus: () => {
        focusOnNode(view, this.node);
      },
      doc: view.dom?.ownerDocument,
      // Measure in CodeMirror's read phase instead of forcing layout
      schedule: (read, write) => view.requestMeasure({ read, write }),
    });

    return this.base.el;
  }
}
