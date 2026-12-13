import { MarkdownPostProcessorContext, TFile } from "obsidian";
import { CountWidget, COUNT_REGEX } from "./count";
import { CountLimitWidget, COUNT_LIMIT_REGEX } from "./countlimit";
import { TrackWidget, TRACK_REGEX } from "./track";
import { ClockWidget, CLOCK_REGEX } from "./clock";
import { DiceWidget, DICE_REGEX } from "./dice";
import { SpaceWidget, SPACE_REGEX } from "./space";
import Plugin from "../../main";
import {
  isInlineEnabled,
  isInlineKindEnabled,
  isInlineLocked,
} from "../../settings";
import { WidthCache } from "../base";

// Reading view inline elements
export const soloToolkitPostprocessor = (plugin: Plugin) => {
  const spaceStore = new WidthCache<string>();

  return (element: HTMLElement, ctx: MarkdownPostProcessorContext) => {
    const settings = plugin.settings;
    if (!isInlineEnabled(settings)) return;
    const locked = isInlineLocked(settings);

    const nodeList = element.findAll("code");
    if (!nodeList.length) return;
    const file = plugin.app.vault.getAbstractFileByPath(ctx.sourcePath);
    if (!(file instanceof TFile)) return;
    const section = ctx.getSectionInfo(element);
    // if (!section) return;

    const sourceElement =
      element.closest<HTMLElement>('[data-kanban-source-line-start]') ?? element;
    const kanbanLineStart = Number(sourceElement.dataset.kanbanSourceLineStart);
    const kanbanLineEnd = Number(sourceElement.dataset.kanbanSourceLineEnd);
    const hasKanbanSourceRange =
      Number.isFinite(kanbanLineStart) && Number.isFinite(kanbanLineEnd);
    const lineStart = hasKanbanSourceRange
      ? kanbanLineStart + (section?.lineStart ?? 0)
      : (section?.lineStart ?? -1);
    const lineEnd = hasKanbanSourceRange
      ? kanbanLineStart + (section?.lineEnd ?? kanbanLineEnd - kanbanLineStart)
      : (section?.lineEnd ?? -1);
    const indexMap = {
      count: 0,
      countLimit: 0,
      clock: 0,
      track: 0,
      dice: 0,
      space: 0,
    };

    for (let i = 0; i < nodeList.length; i++) {
      const node = nodeList[i];
      // Code blocks are not inline elements
      if (node.parentElement?.tagName === "PRE") continue;
      const mdText = `\`${node.textContent ?? ""}\``;

      // `d20`
      if (
        DICE_REGEX.test(mdText) &&
        isInlineKindEnabled(settings, "dice")
      ) {
        const widget = new DiceWidget({
          app: plugin.app,
          file,
          lineStart,
          lineEnd,
          index: indexMap.dice++,
          originalText: mdText,
          locked,
        });
        node.replaceWith(widget.toDOM());
      } else if (
        // `3`
        COUNT_REGEX.test(mdText) &&
        isInlineKindEnabled(settings, "count")
      ) {
        const widget = new CountWidget({
          app: plugin.app,
          file,
          lineStart,
          lineEnd,
          index: indexMap.count++,
          originalText: mdText,
          locked,
        });
        node.replaceWith(widget.toDOM());
      } else if (
        // `1/6`
        COUNT_LIMIT_REGEX.test(mdText) &&
        isInlineKindEnabled(settings, "count")
      ) {
        const widget = new CountLimitWidget({
          app: plugin.app,
          file,
          lineStart,
          lineEnd,
          index: indexMap.countLimit++,
          originalText: mdText,
          locked,
        });
        node.replaceWith(widget.toDOM());
      } else if (
        // `boxes:1/10`
        TRACK_REGEX.test(mdText) &&
        isInlineKindEnabled(settings, "track")
      ) {
        const widget = new TrackWidget({
          app: plugin.app,
          file,
          lineStart,
          lineEnd,
          index: indexMap.track++,
          originalText: mdText,
          highlight: plugin.settings.inlineProgressHighlight ?? true,
          locked,
        });
        node.replaceWith(widget.toDOM());
      } else if (
        // `clock:1/6` / `smclock: 1/6`
        CLOCK_REGEX.test(mdText) &&
        isInlineKindEnabled(settings, "clock")
      ) {
        const widget = new ClockWidget({
          app: plugin.app,
          file,
          lineStart,
          lineEnd,
          index: indexMap.clock++,
          originalText: mdText,
          locked,
        });
        node.replaceWith(widget.toDOM());
      } else if (
        // ` `
        SPACE_REGEX.test(mdText) &&
        isInlineKindEnabled(settings, "space")
      ) {
        const thisWidgetIndex = `${
          ctx.sourcePath
        }.${lineStart}.${lineEnd}.${indexMap.space++}`;
        const widget = new SpaceWidget({
          originalText: mdText,
          initialWidth: spaceStore.get(thisWidgetIndex) || 0,
          updateInitialWidth: (width: number) => {
            spaceStore.set(thisWidgetIndex, width);
          },
        });
        node.replaceWith(widget.toDOM());
      }
    }
  };
};
