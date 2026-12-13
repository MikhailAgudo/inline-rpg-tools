/**
 * Reading view: after Obsidian renders a note (or an embed, hover preview,
 * canvas card or Kanban card), replace our inline code with widgets.
 */

import { App, MarkdownPostProcessorContext, TFile } from "obsidian";
import { InlineRpgToolsSettings, isInlineEnabled } from "../../settings";
import {
  identifyInlineElement,
  InlineElementType,
  widgetSettingsFrom,
} from "../registry";
import { TabStopWidget, WidthCache } from "../widgets/tab-stop";
import { ReadingViewWidget } from "./widget";

/** What the post-processor needs from the plugin */
type PluginHost = {
  app: App;
  settings: Partial<InlineRpgToolsSettings>;
};

/**
 * The lines (counted from 0) of the note that a rendered section shows,
 * or -1 when Obsidian can't tell.
 *
 * The Kanban plugin renders each card on its own and marks it with
 * `data-kanban-source-line-start` and `-end`. The section lines Obsidian
 * reports for a card count from the card's first line, so add that line.
 */
const findSectionLines = (
  sectionEl: HTMLElement,
  context: MarkdownPostProcessorContext,
): { lineStart: number; lineEnd: number } => {
  const section = context.getSectionInfo(sectionEl);

  const kanbanCard =
    sectionEl.closest<HTMLElement>("[data-kanban-source-line-start]") ??
    sectionEl;
  const kanbanStart = Number(kanbanCard.dataset.kanbanSourceLineStart);
  const kanbanEnd = Number(kanbanCard.dataset.kanbanSourceLineEnd);
  const isInKanbanCard =
    Number.isFinite(kanbanStart) && Number.isFinite(kanbanEnd);

  if (isInKanbanCard) {
    return {
      lineStart: kanbanStart + (section?.lineStart ?? 0),
      lineEnd: kanbanStart + (section?.lineEnd ?? kanbanEnd - kanbanStart),
    };
  }

  return {
    lineStart: section?.lineStart ?? -1,
    lineEnd: section?.lineEnd ?? -1,
  };
};

/** The function to register with `registerMarkdownPostProcessor` */
export const createReadingViewPostProcessor = (plugin: PluginHost) => {
  // Measured tab stop widths, so a re-rendered tab stop starts at the right
  // width
  const tabStopWidths = new WidthCache<string>();

  return (sectionEl: HTMLElement, context: MarkdownPostProcessorContext) => {
    const settings = plugin.settings;
    if (!isInlineEnabled(settings)) {
      return;
    }

    const codeElements = sectionEl.findAll("code");
    if (!codeElements.length) {
      return;
    }

    const file = plugin.app.vault.getAbstractFileByPath(context.sourcePath);
    if (!(file instanceof TFile)) {
      return;
    }

    const { lineStart, lineEnd } = findSectionLines(sectionEl, context);
    const widgetSettings = widgetSettingsFrom(settings);

    // How many elements of each type came before, so each widget knows
    // its place: "the 2nd counter in this section"
    const countByType = new Map<InlineElementType, number>();
    const takeNextIndex = (type: InlineElementType): number => {
      const index = countByType.get(type) ?? 0;
      countByType.set(type, index + 1);
      return index;
    };

    for (const codeEl of codeElements) {
      // Code blocks are not inline code
      if (codeEl.parentElement?.tagName === "PRE") {
        continue;
      }

      const markdown = `\`${codeEl.textContent ?? ""}\``;
      const definition = identifyInlineElement(markdown, settings);

      if (!definition) {
        continue;
      }

      const index = takeNextIndex(definition.type);

      if (definition.type === "tabStop") {
        const widthKey = `${context.sourcePath}.${lineStart}.${lineEnd}.${index}`;
        const tabStop = new TabStopWidget({
          markdown,
          initialWidth: tabStopWidths.get(widthKey) || 0,
          updateInitialWidth: (width) => tabStopWidths.set(widthKey, width),
        });

        tabStop.generateDOM({ measureWhenInserted: true });
        codeEl.replaceWith(tabStop.el);
        continue;
      }

      const widget = new ReadingViewWidget({
        widget: definition.createWidget(markdown, widgetSettings),
        app: plugin.app,
        file,
        lineStart,
        lineEnd,
        index,
        searchRegex: definition.searchRegex,
        markdown,
      });

      codeEl.replaceWith(widget.toDOM());
    }
  };
};
