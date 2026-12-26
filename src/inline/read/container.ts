/** What a part of a note is drawn into. */

import { MarkdownPostProcessorContext } from "obsidian";

/**
 * The element that Obsidian draws a part of a note into: the whole note in
 * Reading view, or a single table or callout in a note that is being edited
 * (Live Preview).
 *
 * Obsidian's type definitions leave this out, so it may be missing.
 */
export const findContainer = (
  context: MarkdownPostProcessorContext,
): HTMLElement | undefined =>
  (context as { containerEl?: HTMLElement }).containerEl;
