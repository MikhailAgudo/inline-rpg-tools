import { Text } from "@codemirror/state";
import { EditorView } from "@codemirror/view";

/** Document positions of a widget's inline code */
export type SourceRange = { from: number; to: number };

export const isInlineCodeNode = (name: string): boolean => {
  if (name.includes("formatting")) return false;
  return (
    name === "inline-code" ||
    name === "InlineCode" ||
    name.includes("inline-code") ||
    name.includes("InlineCode")
  );
};

const isBacktickWrapped = (text: string): boolean =>
  text.startsWith("`") && text.endsWith("`") && text.length >= 2;

export const getInlineCodeSpan = (
  doc: Text,
  from: number,
  to: number,
): { from: number; to: number; text: string } => {
  const inner = doc.sliceString(from, to);
  if (isBacktickWrapped(inner)) {
    return { from, to, text: inner };
  }

  const expandedFrom = Math.max(0, from - 1);
  const expandedTo = Math.min(doc.length, to + 1);
  const expanded = doc.sliceString(expandedFrom, expandedTo);
  if (isBacktickWrapped(expanded)) {
    return { from: expandedFrom, to: expandedTo, text: expanded };
  }

  const left = doc.sliceString(expandedFrom, to);
  if (isBacktickWrapped(left)) {
    return { from: expandedFrom, to, text: left };
  }

  const right = doc.sliceString(from, expandedTo);
  if (isBacktickWrapped(right)) {
    return { from, to: expandedTo, text: right };
  }

  return { from, to, text: inner };
};

const stripBackticks = (text: string): string =>
  text.replace(/^`+|`+$/g, "").trim();

const posOfDOM = (view: EditorView, dom?: HTMLElement): number | null => {
  if (!dom || typeof view.posAtDOM !== "function") return null;
  try {
    const pos = view.posAtDOM(dom);
    return typeof pos === "number" ? pos : null;
  } catch (e) {
    return null;
  }
};

/**
 * Find the current document range of a widget's inline code.
 *
 * The positions a widget holds can be stale (e.g. after edits elsewhere
 * in the document), so verify that they still cover the widget's original
 * text. Otherwise locate the closest matching code span, so a stale position
 * never overwrites unrelated text.
 */
const resolveInlineCodeRange = (
  view: EditorView,
  node: SourceRange,
  opts?: { originalText?: string; dom?: HTMLElement },
): SourceRange | null => {
  const doc = view.state.doc;
  const expected = opts?.originalText ? stripBackticks(opts.originalText) : "";
  if (!expected) return { from: node.from, to: node.to };

  const inRange = node.from >= 0 && node.to <= doc.length && node.from <= node.to;
  if (inRange && stripBackticks(doc.sliceString(node.from, node.to)) === expected) {
    return { from: node.from, to: node.to };
  }

  const needle = `\`${expected}\``;
  const anchor = Math.min(
    Math.max(posOfDOM(view, opts?.dom) ?? node.from, 0),
    doc.length,
  );

  // The widget's own line is the likely place; search it before the rest of
  // the note, and go line by line instead of copying the whole note
  const closestOnLine = (lineNumber: number): number | null => {
    const line = doc.line(lineNumber);
    let best: number | null = null;
    for (
      let index = line.text.indexOf(needle);
      index !== -1;
      index = line.text.indexOf(needle, index + 1)
    ) {
      const pos = line.from + index;
      if (best === null || Math.abs(pos - anchor) < Math.abs(best - anchor)) {
        best = pos;
      }
    }
    return best;
  };

  const anchorLine = doc.lineAt(anchor).number;
  let best = closestOnLine(anchorLine);
  if (best === null) {
    for (let lineNumber = 1; lineNumber <= doc.lines; lineNumber++) {
      if (lineNumber === anchorLine) continue;
      const pos = closestOnLine(lineNumber);
      if (
        pos !== null &&
        (best === null || Math.abs(pos - anchor) < Math.abs(best - anchor))
      ) {
        best = pos;
      }
    }
  }

  if (best === null) return null;
  return { from: best, to: best + needle.length };
};

export const replaceInlineCode = (
  view: EditorView,
  node: SourceRange,
  getText: (wrap?: string) => string,
  opts?: { originalText?: string; dom?: HTMLElement },
) => {
  const range = resolveInlineCodeRange(view, node, opts);
  if (!range) return;

  const current = view.state.doc.sliceString(range.from, range.to);
  const wrap = isBacktickWrapped(current) ? "`" : "";
  view.dispatch({
    changes: [
      {
        from: range.from,
        to: range.to,
        insert: getText(wrap),
      },
    ],
  });
};

export const focusOnNode = (view: EditorView, node: SourceRange) => {
  const pos = node.to;
  view.dispatch({
    selection: { anchor: pos, head: pos },
  });
  // FIXME: for some reason this.node.to results in: `1`|
  //        while this.node.to - 1 results in: `|1`
  //        thus a timeout fix :(
  setTimeout(() => {
    // The editor may have been closed or the note shortened in the meantime
    if (view.dom && !view.dom.isConnected) return;
    if (view.state && pos > view.state.doc.length) return;
    view.dispatch({
      selection: { anchor: pos, head: pos },
    });
  }, 33);
};
