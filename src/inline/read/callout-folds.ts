/**
 * Keeps folded callouts the way the reader left them.
 *
 *   > [!note]- This one starts closed
 *   > `d6`
 *
 * After every saved change, Obsidian draws the callout again, and a new
 * callout starts open or closed as the note says. Without this file, the
 * callout above would close after every roll.
 */

import { MarkdownPostProcessorContext } from "obsidian";
import { findContainer } from "./container";

/** On a callout that is folded closed */
const CLOSED_CSS_CLASS = "is-collapsed";

/** The callouts in an element, without those of notes embedded in it */
const findCallouts = (el: HTMLElement): HTMLElement[] =>
  Array.from(el.querySelectorAll<HTMLElement>(".callout")).filter(
    (calloutEl) => {
      const embedEl = calloutEl.closest(".internal-embed");
      return !embedEl || !el.contains(embedEl);
    },
  );

/**
 * Open and close the callouts in a newly drawn element like those in the
 * element it replaces. Call this before the new one is on screen, so that
 * nothing is seen to move.
 */
export const copyCalloutFolds = (
  previousEl: HTMLElement,
  newEl: HTMLElement,
) => {
  const previousCallouts = findCallouts(previousEl);
  const newCallouts = findCallouts(newEl);

  if (previousCallouts.length !== newCallouts.length) {
    return;
  }

  newCallouts.forEach((calloutEl, position) => {
    const previousCalloutEl = previousCallouts[position];

    // "+" or "-". When someone changed that in the note, follow the note.
    const hasSameFoldMark =
      calloutEl.dataset.calloutFold === previousCalloutEl.dataset.calloutFold;

    const wasClosed = previousCalloutEl.classList.contains(CLOSED_CSS_CLASS);
    const isClosed = calloutEl.classList.contains(CLOSED_CSS_CLASS);

    if (!hasSameFoldMark || isClosed === wasClosed) {
      return;
    }

    // Press the arrow in the title, because Obsidian itself has to know
    // whether the callout is open
    calloutEl.querySelector<HTMLElement>(".callout-fold")?.click();

    // Obsidian hides the text at the end of its closing animation. Hide it
    // now, or it would be on screen for a moment.
    if (wasClosed) {
      const contentEl =
        calloutEl.querySelector<HTMLElement>(".callout-content");
      contentEl?.style.setProperty("display", "none");
    }
  });
};

/** The newest section with callouts in each place in Reading view */
const sectionsByPlace = new WeakMap<HTMLElement, Map<string, HTMLElement>>();

/**
 * Keep the callouts of a section in Reading view as they are on screen now.
 * Call this when the section is drawn. The old one is still on screen then.
 */
export const keepCalloutFolds = (
  sectionEl: HTMLElement,
  context: MarkdownPostProcessorContext,
  lineStart: number,
) => {
  const containerEl = findContainer(context);

  if (!containerEl || lineStart === -1 || !findCallouts(sectionEl).length) {
    return;
  }

  const sections =
    sectionsByPlace.get(containerEl) ?? new Map<string, HTMLElement>();
  sectionsByPlace.set(containerEl, sections);

  const place = `${context.sourcePath}, line ${lineStart}`;
  const previousSectionEl = sections.get(place);

  if (previousSectionEl?.isConnected) {
    copyCalloutFolds(previousSectionEl, sectionEl);
  }

  sections.set(place, sectionEl);
};
