/**
 * The list of inline element types: start here.
 *
 * Both views (Live Preview and Reading view) use this list to find out
 * whether a piece of inline code is one of our elements, and to create its
 * widget. To add a new element type, write its widget in ./widgets and add
 * it here.
 */

import {
  ElementToggleSetting,
  InlineRpgToolsSettings,
  isElementTypeEnabled,
  isInlineLocked,
  readSetting,
} from "../settings";
import {
  CLOCK_REGEX,
  CLOCK_SEARCH_REGEX,
  ClockWidget,
  COUNTER_REGEX,
  COUNTER_SEARCH_REGEX,
  CounterWidget,
  createDiceWidget,
  DICE_REGEX,
  DICE_SEARCH_REGEX,
  DRAW_REGEX,
  DRAW_SEARCH_REGEX,
  DrawWidget,
  InteractiveWidget,
  IRONSWORN_TRACK_REGEX,
  IRONSWORN_TRACK_SEARCH_REGEX,
  IronswornTrackWidget,
  LIMITED_COUNTER_REGEX,
  LIMITED_COUNTER_SEARCH_REGEX,
  LimitedCounterWidget,
  TAB_STOP_REGEX,
  TRACK_REGEX,
  TRACK_SEARCH_REGEX,
  TrackWidget,
} from "./widgets";

/** The settings every widget is created with */
export type WidgetSettings = {
  /** The "Lock all inline elements" setting */
  lockedBySettings: boolean;

  /** The "Group progress boxes by five" setting (progress tracks only) */
  markEveryFifth: boolean;
};

/** An element the user can click to change: dice, cards, counters, clocks... */
type InteractiveElementDefinition = {
  type:
    | "dice"
    | "draw"
    | "counter"
    | "limitedCounter"
    | "track"
    | "ironswornTrack"
    | "clock";

  /** Matches the whole inline code span: "`3/10`" */
  regex: RegExp;

  /**
   * Finds every element of this type in a line. Reading view uses it to
   * find the element in the note when saving a change.
   */
  searchRegex: RegExp;

  /** The setting that turns this element type on and off */
  setting: ElementToggleSetting;

  createWidget: (
    markdown: string,
    settings: WidgetSettings,
  ) => InteractiveWidget;
};

/** A tab stop: not clickable, and drawn by its own widget */
type TabStopDefinition = {
  type: "tabStop";
  regex: RegExp;
  setting: ElementToggleSetting;
};

export type InlineElementDefinition =
  | InteractiveElementDefinition
  | TabStopDefinition;

export type InlineElementType = InlineElementDefinition["type"];

/**
 * Every element type, in the order they are tried. The patterns don't
 * overlap (the tests check this), so the order doesn't change the result.
 */
export const INLINE_ELEMENTS: InlineElementDefinition[] = [
  {
    // `d20`, `2d6+3: 4, 2, 3 (9)`, and rows of dice: `d6+: 4, 2, 6`
    type: "dice",
    regex: DICE_REGEX,
    searchRegex: DICE_SEARCH_REGEX,
    setting: "inlineDice",
    createWidget: (markdown, { lockedBySettings }) =>
      createDiceWidget({ markdown, lockedBySettings }),
  },
  {
    // `3dC: K♥, 7♠, 10♦`, `dD: 3-5`, `2dC+: K♥, 7♠, 10♦`
    type: "draw",
    regex: DRAW_REGEX,
    searchRegex: DRAW_SEARCH_REGEX,
    setting: "inlineDice",
    createWidget: (markdown, { lockedBySettings }) =>
      new DrawWidget({ markdown, lockedBySettings }),
  },
  {
    // `3`
    type: "counter",
    regex: COUNTER_REGEX,
    searchRegex: COUNTER_SEARCH_REGEX,
    setting: "inlineCount",
    createWidget: (markdown, { lockedBySettings }) =>
      new CounterWidget({ markdown, lockedBySettings }),
  },
  {
    // `3/10`
    type: "limitedCounter",
    regex: LIMITED_COUNTER_REGEX,
    searchRegex: LIMITED_COUNTER_SEARCH_REGEX,
    setting: "inlineCount",
    createWidget: (markdown, { lockedBySettings }) =>
      new LimitedCounterWidget({ markdown, lockedBySettings }),
  },
  {
    // `boxes: 2/5`
    type: "track",
    regex: TRACK_REGEX,
    searchRegex: TRACK_SEARCH_REGEX,
    setting: "inlineTrack",
    createWidget: (markdown, { lockedBySettings, markEveryFifth }) =>
      new TrackWidget({ markdown, lockedBySettings, markEveryFifth }),
  },
  {
    // `dangerous: 8/40`
    type: "ironswornTrack",
    regex: IRONSWORN_TRACK_REGEX,
    searchRegex: IRONSWORN_TRACK_SEARCH_REGEX,
    setting: "inlineTrack",
    createWidget: (markdown, { lockedBySettings, markEveryFifth }) =>
      new IronswornTrackWidget({ markdown, lockedBySettings, markEveryFifth }),
  },
  {
    // `clock: 2/6`
    type: "clock",
    regex: CLOCK_REGEX,
    searchRegex: CLOCK_SEARCH_REGEX,
    setting: "inlineClock",
    createWidget: (markdown, { lockedBySettings }) =>
      new ClockWidget({ markdown, lockedBySettings }),
  },
  {
    // ` `
    type: "tabStop",
    regex: TAB_STOP_REGEX,
    setting: "inlineSpace",
  },
];

/**
 * Which element a piece of inline code is: "`3/10`" → the limited counter.
 * Returns undefined when it's none of ours, or when its type is turned off
 * in the settings.
 */
export const identifyInlineElement = (
  markdown: string,
  settings: Partial<InlineRpgToolsSettings> | undefined,
): InlineElementDefinition | undefined => {
  const definition = INLINE_ELEMENTS.find((candidate) =>
    candidate.regex.test(markdown),
  );

  if (!definition || !isElementTypeEnabled(settings, definition.setting)) {
    return undefined;
  }

  return definition;
};

/** The settings to create widgets with */
export const widgetSettingsFrom = (
  settings: Partial<InlineRpgToolsSettings> | undefined,
): WidgetSettings => ({
  lockedBySettings: isInlineLocked(settings),
  markEveryFifth: !!readSetting(settings, "inlineProgressHighlight"),
});
