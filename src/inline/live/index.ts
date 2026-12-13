import { syntaxTree } from "@codemirror/language";
import {
  ChangeSet,
  EditorSelection,
  RangeSetBuilder,
  SelectionRange,
  StateEffect,
} from "@codemirror/state";
import {
  Decoration,
  DecorationSet,
  EditorView,
  PluginSpec,
  PluginValue,
  ViewPlugin,
  ViewUpdate,
  WidgetType,
} from "@codemirror/view";
import { editorLivePreviewField } from "obsidian";
import { CountWidget, COUNT_REGEX } from "./count";
import { CountLimitWidget, COUNT_LIMIT_REGEX } from "./countlimit";
import { TrackWidget, TRACK_REGEX } from "./track";
import { ClockWidget, CLOCK_REGEX } from "./clock";
import { DiceWidget, DICE_REGEX } from "./dice";
import { SpaceWidget, SPACE_REGEX } from "./space";
import { WidthCache } from "../base";
import { getInlineCodeSpan, isInlineCodeNode, SourceRange } from "./shared";
import Plugin from "../../main";
import {
  inlineSettingsSignature,
  isInlineEnabled,
  isInlineKindEnabled,
  isInlineLocked,
} from "../../settings";

type WidgetKind =
  | "dice"
  | "count"
  | "countlimit"
  | "track"
  | "clock"
  | "space";

type Candidate = {
  from: number;
  to: number;
  spanFrom: number;
  spanTo: number;
  node: SourceRange;
  text: string;
  meta: string;
  kind: WidgetKind;
  decoration?: Decoration;
  decorated: boolean;
};

type PositionRange = { from: number; to: number };

let pluginRef: Plugin;

/**
 * Dispatch this after the plugin settings change so Live Preview widgets are
 * rebuilt. Without it, updates skip re-reading the settings.
 */
export const refreshInlineWidgets = StateEffect.define<null>();

const hasRefreshEffect = (update: ViewUpdate): boolean =>
  update.transactions.some((tr) =>
    tr.effects.some((effect) => effect.is(refreshInlineWidgets)),
  );

// Live preview mode inline elements
class TrackPlugin implements PluginValue {
  decorations: DecorationSet = Decoration.none;
  candidates: Candidate[] = [];
  lastSelection?: EditorSelection;
  lastHighlight?: boolean;
  lastSettings?: string;
  lastTree?: ReturnType<typeof syntaxTree>;
  cacheValid = false;
  spaceStore = new WidthCache<string>();
  spaceStoreIndex = new WidthCache<number>();

  constructor(view: EditorView) {
    if (!isInlineEnabled(pluginRef?.settings)) return;
    if (!view.state.field(editorLivePreviewField, false)) return;
    this.rebuildDecorations(
      view,
      pluginRef?.settings?.inlineProgressHighlight ?? true,
    );
  }

  update(update: ViewUpdate) {
    const isLivePreview = update.state.field(editorLivePreviewField);
    const isEnabled = isInlineEnabled(pluginRef?.settings) && isLivePreview;

    if (!isEnabled) {
      this.decorations = Decoration.none;
      this.candidates = [];
      this.lastSelection = undefined;
      this.cacheValid = false;
      this.lastSettings = undefined;
      return;
    }

    const highlight = pluginRef?.settings?.inlineProgressHighlight ?? true;
    // Settings only change through the refresh effect, so the signature is
    // computed once per settings change rather than on every update
    const settingsChanged =
      highlight !== this.lastHighlight ||
      (hasRefreshEffect(update) &&
        inlineSettingsSignature(pluginRef?.settings) !== this.lastSettings);
    const candidatesAreStale =
      !this.cacheValid ||
      settingsChanged ||
      update.docChanged ||
      update.viewportChanged ||
      this.syntaxTreeAdvanced(update);

    if (candidatesAreStale) {
      // Keep existing widgets for unchanged elements unless the settings
      // changed how every widget is drawn
      const reuse = this.cacheValid && !settingsChanged;
      this.rebuildDecorations(
        update.view,
        highlight,
        reuse ? update.changes : undefined,
        reuse,
      );
      return;
    }

    if (update.selectionSet) {
      const previousSelection =
        this.lastSelection ?? update.startState.selection;
      this.updateSelection(previousSelection, update.state.selection);
      this.lastSelection = update.state.selection;
    }
  }

  destroy() {}

  /**
   * Long notes are parsed in the background, and the parser reports progress
   * through effect-only transactions. Rebuild when the tree has changed so
   * widgets in newly parsed ranges appear without waiting for an edit.
   * Plain selection updates carry no effects and never touch the tree.
   */
  private syntaxTreeAdvanced(update: ViewUpdate): boolean {
    if (!update.transactions.some((tr) => tr.effects.length > 0)) return false;
    return syntaxTree(update.state) !== this.lastTree;
  }

  /**
   * Find the elements in view and decorate them. With `reuse`, an element
   * whose text and position (mapped through `changes`) are unchanged keeps
   * its widget, so typing elsewhere doesn't construct and parse every widget
   * in view again.
   */
  private rebuildDecorations(
    view: EditorView,
    highlight: boolean,
    changes?: ChangeSet,
    reuse = false,
  ) {
    const previous = new Map<string, Candidate>();
    if (reuse) {
      for (const candidate of this.candidates) {
        if (!candidate.decoration) continue;
        let spanFrom = candidate.spanFrom;
        if (changes && !changes.empty) {
          if (changes.touchesRange(candidate.spanFrom, candidate.spanTo)) {
            continue;
          }
          spanFrom = changes.mapPos(candidate.spanFrom);
        }
        previous.set(`${spanFrom}:${candidate.text}`, candidate);
      }
    }

    const candidates = this.collectCandidates(view);
    const builder = new RangeSetBuilder<Decoration>();
    let widgetIndex = 0;

    for (const candidate of candidates) {
      const kept = previous.get(`${candidate.spanFrom}:${candidate.text}`);
      if (kept?.decoration && kept.kind === candidate.kind) {
        candidate.decoration = kept.decoration;
        const widget = kept.decoration.spec.widget as { node: SourceRange };
        widget.node = candidate.node;
      } else {
        const widget = this.createWidget(candidate, highlight, widgetIndex);
        candidate.decoration = Decoration.replace({ widget });
      }
      if (candidate.kind === "space") widgetIndex++;

      candidate.decorated = !this.isRangeSelected(
        candidate.spanFrom,
        candidate.spanTo,
        view.state.selection,
      );

      if (candidate.decorated) {
        builder.add(candidate.from, candidate.to, candidate.decoration);
      }
    }

    this.candidates = candidates;
    this.decorations = builder.finish();
    this.lastSelection = view.state.selection;
    this.lastHighlight = highlight;
    this.lastSettings = inlineSettingsSignature(pluginRef?.settings);
    this.cacheValid = true;
  }

  private collectCandidates(view: EditorView): Candidate[] {
    const candidates: Candidate[] = [];
    const seenSpans = new Set<string>();
    const tree = syntaxTree(view.state);
    this.lastTree = tree;

    // Keep the shared node-name/span helpers here so nested blocks such as
    // callouts, lists, and blockquotes follow the same discovery path.
    for (const { from, to } of view.visibleRanges) {
      tree.iterate({
        from,
        to,
        enter: (node) => {
          if (!isInlineCodeNode(node.type.name)) return;

          const span = getInlineCodeSpan(view.state.doc, node.from, node.to);
          const spanKey = `${span.from}:${span.to}`;
          if (seenSpans.has(spanKey)) return;
          seenSpans.add(spanKey);

          const text = span.text.trim();
          const kind = this.getWidgetKind(text);
          if (!kind) return;

          candidates.push({
            from: node.from,
            to: node.to,
            spanFrom: span.from,
            spanTo: span.to,
            node: { from: node.from, to: node.to },
            text,
            meta: `${span.from}:${span.to}:${text}`,
            kind,
            decorated: false,
          });
        },
      });
    }

    return candidates.sort((left, right) => left.spanFrom - right.spanFrom);
  }

  private getWidgetKind(text: string): WidgetKind | undefined {
    const settings = pluginRef?.settings;
    if (DICE_REGEX.test(text)) {
      return isInlineKindEnabled(settings, "dice") ? "dice" : undefined;
    }
    if (COUNT_REGEX.test(text)) {
      return isInlineKindEnabled(settings, "count") ? "count" : undefined;
    }
    if (COUNT_LIMIT_REGEX.test(text)) {
      return isInlineKindEnabled(settings, "count") ? "countlimit" : undefined;
    }
    if (TRACK_REGEX.test(text)) {
      return isInlineKindEnabled(settings, "track") ? "track" : undefined;
    }
    if (CLOCK_REGEX.test(text)) {
      return isInlineKindEnabled(settings, "clock") ? "clock" : undefined;
    }
    if (SPACE_REGEX.test(text)) {
      return isInlineKindEnabled(settings, "space") ? "space" : undefined;
    }
    return undefined;
  }

  private createWidget(
    candidate: Candidate,
    highlight: boolean,
    widgetIndex: number,
  ): WidgetType {
    const { node, text, kind, meta } = candidate;
    const locked = isInlineLocked(pluginRef?.settings);

    switch (kind) {
      case "dice":
        return new DiceWidget({
          originalNode: node,
          originalText: text,
          locked,
        });
      case "count":
        return new CountWidget({
          originalNode: node,
          originalText: text,
          locked,
        });
      case "countlimit":
        return new CountLimitWidget({
          originalNode: node,
          originalText: text,
          locked,
        });
      case "track":
        return new TrackWidget({
          originalNode: node,
          originalText: text,
          highlight,
          locked,
        });
      case "clock":
        return new ClockWidget({
          originalNode: node,
          originalText: text,
          locked,
        });
      case "space":
        return new SpaceWidget({
          originalNode: node,
          originalText: text,
          initialWidth:
            this.spaceStore.get(meta) ||
            this.spaceStoreIndex.get(widgetIndex) ||
            0,
          updateInitialWidth: (width: number) => {
            this.spaceStore.set(meta, width);
            this.spaceStoreIndex.set(widgetIndex, width);
          },
        });
      default: {
        const unreachable: never = kind;
        return unreachable;
      }
    }
  }

  private updateSelection(
    previousSelection: EditorSelection,
    selection: EditorSelection,
  ) {
    const affectedCandidates = this.getAffectedCandidates(
      previousSelection,
      selection,
    );

    for (const candidate of affectedCandidates) {
      const shouldDecorate = !this.isRangeSelected(
        candidate.spanFrom,
        candidate.spanTo,
        selection,
      );
      if (shouldDecorate === candidate.decorated) continue;

      const decoration = candidate.decoration;
      if (!decoration) continue;

      if (shouldDecorate) {
        this.decorations = this.decorations.update({
          add: [decoration.range(candidate.from, candidate.to)],
        });
      } else {
        this.decorations = this.decorations.update({
          filterFrom: candidate.from,
          filterTo: candidate.to,
          filter: (from, to, value) =>
            from !== candidate.from ||
            to !== candidate.to ||
            value !== decoration,
        });
      }

      candidate.decorated = shouldDecorate;
    }
  }

  /**
   * Find only spans that could change visibility. For the normal single-range
   * selection, movement within an overlapping selection changes visibility
   * only near its endpoints. Multi-range selections use a straightforward
   * cached-candidate pass; neither path reparses the syntax tree.
   */
  private getAffectedCandidates(
    previousSelection: EditorSelection,
    selection: EditorSelection,
  ): Candidate[] {
    if (
      previousSelection.ranges.length !== 1 ||
      selection.ranges.length !== 1
    ) {
      return this.candidates;
    }

    const previous = previousSelection.ranges[0];
    const next = selection.ranges[0];
    const intervals: PositionRange[] = [];

    if (previous.empty && next.empty) {
      intervals.push(
        { from: previous.head, to: previous.head },
        { from: next.head, to: next.head },
      );
      return this.findCandidatesInRanges(intervals);
    }

    const overlaps = previous.from <= next.to && next.from <= previous.to;
    if (overlaps) {
      if (previous.from !== next.from) {
        intervals.push({
          from: Math.min(previous.from, next.from),
          to: Math.max(previous.from, next.from),
        });
      }
      if (previous.to !== next.to) {
        intervals.push({
          from: Math.min(previous.to, next.to),
          to: Math.max(previous.to, next.to),
        });
      }
    } else {
      intervals.push(
        { from: previous.from, to: previous.to },
        { from: next.from, to: next.to },
      );
    }

    return this.findCandidatesInRanges(intervals);
  }

  private findCandidatesInRanges(intervals: PositionRange[]): Candidate[] {
    const found = new Set<Candidate>();

    for (const interval of intervals) {
      let low = 0;
      let high = this.candidates.length;

      // Inline code spans are ordered and non-overlapping in the syntax tree.
      // Binary search avoids checking every candidate for ordinary cursor moves.
      while (low < high) {
        const middle = (low + high) >>> 1;
        if (this.candidates[middle].spanTo < interval.from) {
          low = middle + 1;
        } else {
          high = middle;
        }
      }

      for (
        let index = low;
        index < this.candidates.length &&
        this.candidates[index].spanFrom <= interval.to;
        index++
      ) {
        found.add(this.candidates[index]);
      }
    }

    return Array.from(found);
  }

  private isRangeSelected(
    from: number,
    to: number,
    selection: EditorSelection,
  ): boolean {
    return !!selection.ranges.find((range: SelectionRange) =>
      this.rangeIntersects(from, to, range),
    );
  }

  private rangeIntersects(
    from: number,
    to: number,
    range: SelectionRange,
  ): boolean {
    return range.from <= to && range.to >= from;
  }
}

const pluginSpec: PluginSpec<TrackPlugin> = {
  decorations: (value: TrackPlugin) => value.decorations,
};

export const soloToolkitExtension = (plugin: Plugin) => {
  pluginRef = plugin;
  return ViewPlugin.fromClass(TrackPlugin, pluginSpec);
};
