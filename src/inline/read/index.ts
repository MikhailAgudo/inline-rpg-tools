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
import { TabStopWidget } from "../widgets/tab-stop";
import { keepCalloutFolds } from "./callout-folds";
import { continueLiveCallout, findLiveCallout } from "./live-callout";
import { findLiveTableCell } from "./live-table";
import { drawOrKeep, findElementPlace } from "./redraws";
import { ReadingViewWidget } from "./widget";

/** What the post-processor needs from the plugin */
type PluginHost = {
  app: App;
  settings: Partial<InlineRpgToolsSettings>;
};

type SectionLines = { lineStart: number; lineEnd: number };

/**
 * A function that tells the lines (counted from 0) of the note that a
 * rendered section shows, or -1 when Obsidian can't tell.
 *
 * The Kanban plugin renders each card on its own and marks it with
 * `data-kanban-source-line-start` and `-end`. The section lines Obsidian
 * reports for a card count from the card's first line, so add that line.
 * When a card above it is added, moved or grows, Kanban Down updates those
 * marks without drawing the card again, so they are read each time.
 */
const sectionLinesOf = (
  sectionEl: HTMLElement,
  context: MarkdownPostProcessorContext,
): (() => SectionLines) => {
  const section = context.getSectionInfo(sectionEl);

  const kanbanCard =
    sectionEl.closest<HTMLElement>("[data-kanban-source-line-start]") ??
    sectionEl;
  const readKanbanCard = () => {
    const start = Number(kanbanCard.dataset.kanbanSourceLineStart);
    const end = Number(kanbanCard.dataset.kanbanSourceLineEnd);
    return Number.isFinite(start) && Number.isFinite(end)
      ? { start, end }
      : null;
  };

  if (readKanbanCard()) {
    return () => {
      const card = readKanbanCard();
      if (!card) {
        return { lineStart: -1, lineEnd: -1 };
      }

      return {
        lineStart: card.start + (section?.lineStart ?? 0),
        lineEnd: card.start + (section?.lineEnd ?? card.end - card.start),
      };
    };
  }

  const lines = {
    lineStart: section?.lineStart ?? -1,
    lineEnd: section?.lineEnd ?? -1,
  };
  return () => lines;
};

/** The function to register with `registerMarkdownPostProcessor` */
export const createReadingViewPostProcessor = (plugin: PluginHost) => {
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

    const sectionLines = sectionLinesOf(sectionEl, context);
    const liveTableCell = findLiveTableCell(sectionEl, context);
    const liveCalloutEl = findLiveCallout(context);
    const widgetSettings = widgetSettingsFrom(settings);

    // How many elements of each type came before, so each widget knows
    // its place: "the 2nd counter in this section"
    const countByType = new Map<InlineElementType, number>();
    const takeNextIndex = (type: InlineElementType): number => {
      const index = countByType.get(type) ?? 0;
      countByType.set(type, index + 1);
      return index;
    };

    const widgets: ReadingViewWidget[] = [];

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

      if (definition.type === "tabStop") {
        const tabStop = new TabStopWidget(markdown);
        tabStop.generateDOM({});

        codeEl.replaceWith(tabStop.el);
        continue;
      }

      const { type } = definition;
      const index = takeNextIndex(type);

      const widget = new ReadingViewWidget({
        widget: definition.createWidget(markdown, widgetSettings),
        app: plugin.app,
        file,
        sectionLines,
        liveTableCell,
        liveCalloutEl,
        index,
        searchRegex: definition.searchRegex,
        markdown,
      });

      const place = findElementPlace(context, {
        type,
        index,
        lineStart: sectionLines().lineStart,
        liveTableCell,
      });

      codeEl.replaceWith(drawOrKeep(widget, place));
      widgets.push(widget);
    }

    if (liveCalloutEl) {
      continueLiveCallout(liveCalloutEl, sectionEl, widgets);
    } else if (widgets.length) {
      keepCalloutFolds(sectionEl, context, sectionLines().lineStart);
    }
  };
};
