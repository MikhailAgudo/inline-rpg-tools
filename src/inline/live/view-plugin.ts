/**
 * The CodeMirror view plugin behind Live Preview.
 *
 * It finds our inline elements in the visible part of the note and tells
 * CodeMirror to show widgets in their place ("decorations"):
 *
 *   1. `findVisibleElements` walks the syntax tree of the visible lines and
 *      collects the inline code that is one of our elements.
 *   2. `rebuildDecorations` makes a widget for each element, or reuses the
 *      widget from the last rebuild when the element didn't change.
 *   3. While the cursor or selection touches an element, its markdown is
 *      shown instead of its widget, so it can be edited.
 *      `updateSelection` handles cursor moves without rebuilding everything.
 */

import { syntaxTree } from "@codemirror/language";
import {
  ChangeSet,
  EditorSelection,
  EditorState,
  RangeSetBuilder,
  StateEffect,
} from "@codemirror/state";
import {
  Decoration,
  DecorationSet,
  EditorView,
  PluginValue,
  ViewUpdate,
  WidgetType,
} from "@codemirror/view";
import { editorLivePreviewField } from "obsidian";
import {
  InlineRpgToolsSettings,
  inlineSettingsSignature,
  isInlineEnabled,
} from "../../settings";
import {
  identifyInlineElement,
  InlineElementDefinition,
  WidgetSettings,
  widgetSettingsFrom,
} from "../registry";
import { WidthCache } from "../widgets/tab-stop";
import { getInlineCodeSpan, isInlineCodeNode } from "./inline-code";
import {
  elementsInRanges,
  isRangeSelected,
  rangesAffectedBySelectionChange,
} from "./selection";
import { LivePreviewTabStop, LivePreviewWidget } from "./widgets";

/**
 * Dispatch this after the plugin settings change, so Live Preview rebuilds
 * its widgets. Other updates don't re-read the settings.
 */
export const refreshInlineWidgets = StateEffect.define<null>();

const hasRefreshEffect = (update: ViewUpdate): boolean =>
  update.transactions.some((transaction) =>
    transaction.effects.some((effect) => effect.is(refreshInlineWidgets)),
  );

/** One of our elements in the visible part of the note */
type VisibleElement = {
  /** The syntax node's range: what the widget replaces */
  from: number;
  to: number;

  /** The inline code span, backticks included */
  spanFrom: number;
  spanTo: number;

  /** The inline code: "`3/10`" */
  markdown: string;

  definition: InlineElementDefinition;

  /** The widget decoration, once created */
  decoration?: Decoration;

  /** Whether the widget is on screen (not while the selection touches it) */
  isShown: boolean;
};

/** Reused widgets are found by where their inline code starts and its text */
const reuseKey = (spanFrom: number, markdown: string) =>
  `${spanFrom}:${markdown}`;

type SettingsGetter = () => Partial<InlineRpgToolsSettings> | undefined;

export class InlineWidgetsViewPlugin implements PluginValue {
  decorations: DecorationSet = Decoration.none;

  /** The elements found by the last rebuild, sorted by position */
  private elements: VisibleElement[] = [];

  /** The selection that `decorations` reflects */
  private lastSelection?: EditorSelection;

  /** The settings signature at the last rebuild */
  private lastSettingsSignature?: string;

  /** The syntax tree at the last rebuild */
  private lastTree?: ReturnType<typeof syntaxTree>;

  /** False until the first rebuild, and again after Live Preview was left */
  private hasBuilt = false;

  /**
   * Measured tab stop widths, so a re-drawn tab stop starts at the right
   * width. Remembered by position and text, and by order on screen for when
   * the text before a tab stop changed.
   */
  private tabStopWidthsBySpan = new WidthCache<string>();
  private tabStopWidthsByOrder = new WidthCache<number>();

  constructor(
    view: EditorView,
    private readonly getSettings: SettingsGetter,
  ) {
    if (this.isActive(view.state)) {
      this.rebuildDecorations(view);
    }
  }

  /** Widgets are only shown in Live Preview, with inline elements turned on */
  private isActive(state: EditorState): boolean {
    const isLivePreview = !!state.field(editorLivePreviewField, false);

    return isLivePreview && isInlineEnabled(this.getSettings());
  }

  update(update: ViewUpdate) {
    if (!this.isActive(update.state)) {
      this.clear();
      return;
    }

    // Settings are only read again when the plugin says they changed
    const settingsChanged =
      hasRefreshEffect(update) &&
      inlineSettingsSignature(this.getSettings()) !==
        this.lastSettingsSignature;

    const elementsMayHaveChanged =
      !this.hasBuilt ||
      settingsChanged ||
      update.docChanged ||
      update.viewportChanged ||
      this.syntaxTreeAdvanced(update);

    if (elementsMayHaveChanged) {
      // Keep the widgets of unchanged elements, unless the settings changed
      // how every widget is drawn
      const canReuseWidgets = this.hasBuilt && !settingsChanged;

      this.rebuildDecorations(
        update.view,
        canReuseWidgets ? update.changes : undefined,
      );
      return;
    }

    if (update.selectionSet) {
      this.updateSelection(
        this.lastSelection ?? update.startState.selection,
        update.state.selection,
      );
    }
  }

  destroy() {
    // Nothing to clean up: the widgets' DOM goes away with the editor
  }

  /** Forget everything (Source mode, or inline elements turned off) */
  private clear() {
    this.decorations = Decoration.none;
    this.elements = [];
    this.lastSelection = undefined;
    this.lastSettingsSignature = undefined;
    this.hasBuilt = false;
  }

  /**
   * Long notes are parsed in the background, and the parser reports progress
   * through transactions that only carry effects. Rebuild when the syntax
   * tree has changed, so widgets in newly parsed parts appear without
   * waiting for an edit. Plain cursor moves carry no effects, so they never
   * need this check.
   */
  private syntaxTreeAdvanced(update: ViewUpdate): boolean {
    const hasEffects = update.transactions.some(
      (transaction) => transaction.effects.length > 0,
    );

    if (!hasEffects) {
      return false;
    }

    return syntaxTree(update.state) !== this.lastTree;
  }

  /**
   * Find the elements in view and show widgets for them.
   *
   * With `changesSinceLastBuild`, an element whose text didn't change and
   * that wasn't touched by the changes keeps its widget, so typing
   * somewhere else doesn't rebuild every widget on screen.
   */
  private rebuildDecorations(
    view: EditorView,
    changesSinceLastBuild?: ChangeSet,
  ) {
    const settings = this.getSettings();
    const widgetSettings = widgetSettingsFrom(settings);
    const reusable = this.reusableElements(changesSinceLastBuild);

    const elements = this.findVisibleElements(view);
    const builder = new RangeSetBuilder<Decoration>();
    let tabStopIndex = 0;

    for (const element of elements) {
      const previous = reusable.get(
        reuseKey(element.spanFrom, element.markdown),
      );
      const reusableDecoration =
        previous?.definition.type === element.definition.type
          ? previous.decoration
          : undefined;

      if (reusableDecoration) {
        element.decoration = reusableDecoration;

        // The same widget, at its new position
        const widget = element.decoration.spec.widget as
          | LivePreviewWidget
          | LivePreviewTabStop;
        widget.range = { from: element.from, to: element.to };
      } else {
        const widget = this.createWidget(element, widgetSettings, tabStopIndex);
        element.decoration = Decoration.replace({ widget });
      }

      if (element.definition.type === "tabStop") {
        tabStopIndex++;
      }

      element.isShown = !isRangeSelected(
        { from: element.spanFrom, to: element.spanTo },
        view.state.selection,
      );

      if (element.isShown) {
        builder.add(element.from, element.to, element.decoration);
      }
    }

    this.elements = elements;
    this.decorations = builder.finish();
    this.lastSelection = view.state.selection;
    this.lastSettingsSignature = inlineSettingsSignature(settings);
    this.hasBuilt = true;
  }

  /**
   * The elements from the last rebuild whose widgets can be reused, by
   * reuse key. Their positions are moved along with the changes; elements
   * the changes touched are left out.
   */
  private reusableElements(changes?: ChangeSet): Map<string, VisibleElement> {
    const reusable = new Map<string, VisibleElement>();

    if (!changes) {
      return reusable;
    }

    for (const element of this.elements) {
      if (!element.decoration) {
        continue;
      }

      let spanFrom = element.spanFrom;

      if (!changes.empty) {
        // An edit inside or right next to the element may have changed it
        if (changes.touchesRange(element.spanFrom, element.spanTo)) {
          continue;
        }

        spanFrom = changes.mapPos(element.spanFrom);
      }

      reusable.set(reuseKey(spanFrom, element.markdown), element);
    }

    return reusable;
  }

  /** Collect the inline code in the visible lines that is one of ours */
  private findVisibleElements(view: EditorView): VisibleElement[] {
    const settings = this.getSettings();
    const tree = syntaxTree(view.state);
    this.lastTree = tree;

    const elements: VisibleElement[] = [];

    // The same span can be reached twice: through two visible ranges, or
    // through several syntax nodes inside one span
    const seenSpans = new Set<string>();

    for (const { from, to } of view.visibleRanges) {
      tree.iterate({
        from,
        to,
        enter: (node) => {
          if (!isInlineCodeNode(node.type.name)) {
            return;
          }

          const span = getInlineCodeSpan(view.state.doc, node.from, node.to);
          const spanKey = `${span.from}:${span.to}`;

          if (seenSpans.has(spanKey)) {
            return;
          }
          seenSpans.add(spanKey);

          const markdown = span.text.trim();
          const definition = identifyInlineElement(markdown, settings);

          if (!definition) {
            return;
          }

          elements.push({
            from: node.from,
            to: node.to,
            spanFrom: span.from,
            spanTo: span.to,
            markdown,
            definition,
            isShown: false,
          });
        },
      });
    }

    // Inline code spans don't overlap, so sorting by start is enough
    return elements.sort((left, right) => left.spanFrom - right.spanFrom);
  }

  private createWidget(
    element: VisibleElement,
    widgetSettings: WidgetSettings,
    tabStopIndex: number,
  ): WidgetType {
    const { definition, markdown } = element;
    const range = { from: element.from, to: element.to };

    if (definition.type === "tabStop") {
      const widthKey = `${element.spanFrom}:${element.spanTo}:${markdown}`;

      return new LivePreviewTabStop({
        range,
        markdown,
        initialWidth:
          this.tabStopWidthsBySpan.get(widthKey) ||
          this.tabStopWidthsByOrder.get(tabStopIndex) ||
          0,
        updateInitialWidth: (width) => {
          this.tabStopWidthsBySpan.set(widthKey, width);
          this.tabStopWidthsByOrder.set(tabStopIndex, width);
        },
      });
    }

    return new LivePreviewWidget({
      widget: definition.createWidget(markdown, widgetSettings),
      range,
      markdown,
      lockedBySettings: widgetSettings.lockedBySettings,
      markEveryFifth: widgetSettings.markEveryFifth,
    });
  }

  /**
   * Show or hide widgets after the cursor or selection moved. Only the
   * elements the selection entered or left change, so nothing is rebuilt.
   */
  private updateSelection(
    previousSelection: EditorSelection,
    selection: EditorSelection,
  ) {
    const affectedRanges = rangesAffectedBySelectionChange(
      previousSelection,
      selection,
    );
    const affectedElements = affectedRanges
      ? elementsInRanges(this.elements, affectedRanges)
      : this.elements;

    for (const element of affectedElements) {
      const shouldBeShown = !isRangeSelected(
        { from: element.spanFrom, to: element.spanTo },
        selection,
      );

      const decoration = element.decoration;
      if (shouldBeShown === element.isShown || !decoration) {
        continue;
      }

      if (shouldBeShown) {
        this.decorations = this.decorations.update({
          add: [decoration.range(element.from, element.to)],
        });
      } else {
        this.decorations = this.decorations.update({
          filterFrom: element.from,
          filterTo: element.to,
          // Keep every decoration except this element's
          filter: (from, to, value) =>
            from !== element.from || to !== element.to || value !== decoration,
        });
      }

      element.isShown = shouldBeShown;
    }

    this.lastSelection = selection;
  }
}
