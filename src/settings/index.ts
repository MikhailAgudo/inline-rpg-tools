/**
 * The plugin's settings: what they are, their defaults, helpers to read
 * them, and the settings tab.
 */

import { App, PluginSettingTab, Setting } from "obsidian";
import type InlineRpgToolsPlugin from "../main";
import { currentDocument } from "../utils";

export interface InlineRpgToolsSettings {
  /** Master switch for all inline elements */
  inlineEnabled: boolean;

  /** Dice, cards and dominoes: `d20`, `2d6+3`, `4d6kh3`, `3dC`, `dD` */
  inlineDice: boolean;

  /** Counters and limited counters: `5`, `3/10` */
  inlineCount: boolean;

  /** Progress tracks: `boxes: 1/5`, `circles: 2/6`, `dangerous: 8/40` */
  inlineTrack: boolean;

  /** Progress clocks: `clock: 1/6` */
  inlineClock: boolean;

  /** Tab stops: ` ` */
  inlineSpace: boolean;

  /** Lock every interactive element, without adding `!` to the markdown */
  inlineLocked: boolean;

  /** Leave a gap after every 5th box of progress tracks */
  inlineProgressHighlight: boolean;

  /** How far apart tab stops are, in pixels */
  inlineTabStopWidth: number;
}

export const DEFAULT_SETTINGS: InlineRpgToolsSettings = {
  inlineEnabled: true,
  inlineDice: true,
  inlineCount: true,
  inlineTrack: true,
  inlineClock: true,
  inlineSpace: true,
  inlineLocked: false,
  inlineProgressHighlight: true,
  inlineTabStopWidth: 30,
};

/** The settings that turn one element type on or off */
export type ElementToggleSetting =
  | "inlineDice"
  | "inlineCount"
  | "inlineTrack"
  | "inlineClock"
  | "inlineSpace";

const ELEMENT_TOGGLE_SETTINGS: ElementToggleSetting[] = [
  "inlineDice",
  "inlineCount",
  "inlineTrack",
  "inlineClock",
  "inlineSpace",
];

/** Settings may be missing keys, e.g. when saved by an older version */
type MaybeSettings = Partial<InlineRpgToolsSettings> | undefined;

// ---------------------------------------------------------------------------
// Loading
// ---------------------------------------------------------------------------

/** Settings as saved by older versions of the plugin */
type SavedSettings = Partial<InlineRpgToolsSettings> & {
  /** The old name of `inlineEnabled` */
  inlineCounters?: boolean;
};

/** Bring settings saved by an older version of the plugin up to date */
export const upgradeSavedSettings = (
  saved: SavedSettings | null | undefined,
): Partial<InlineRpgToolsSettings> => {
  if (!saved) {
    return {};
  }

  const { inlineCounters, ...settings } = saved;

  // Older versions of the plugin called the master switch `inlineCounters`
  if (inlineCounters !== undefined && settings.inlineEnabled === undefined) {
    settings.inlineEnabled = inlineCounters;
  }

  return settings;
};

// ---------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------

/** A setting's value, or its default when it isn't set */
export const readSetting = <Key extends keyof InlineRpgToolsSettings>(
  settings: MaybeSettings,
  key: Key,
): InlineRpgToolsSettings[Key] => {
  const value = settings?.[key];

  if (value === undefined) {
    return DEFAULT_SETTINGS[key];
  }

  // TypeScript can't tell that `value` is no longer undefined here
  return value as InlineRpgToolsSettings[Key];
};

/** Whether inline elements are turned on at all (the master switch) */
export const isInlineEnabled = (settings: MaybeSettings): boolean =>
  !!settings?.inlineEnabled;

/** Whether one element type is turned on (and the master switch too) */
export const isElementTypeEnabled = (
  settings: MaybeSettings,
  setting: ElementToggleSetting,
): boolean => isInlineEnabled(settings) && !!readSetting(settings, setting);

/** Whether every interactive element is locked by the settings */
export const isInlineLocked = (settings: MaybeSettings): boolean =>
  !!settings?.inlineLocked;

/**
 * A text that changes whenever a setting that affects the widgets changes.
 * Live Preview compares it to decide whether every widget must be rebuilt.
 * The tab stop width isn't part of it: only the CSS uses that one.
 */
export const inlineSettingsSignature = (settings: MaybeSettings): string =>
  [
    isInlineEnabled(settings),
    readSetting(settings, "inlineProgressHighlight"),
    ...ELEMENT_TOGGLE_SETTINGS.map((setting) =>
      isElementTypeEnabled(settings, setting),
    ),
    isInlineLocked(settings),
  ].join(",");

// ---------------------------------------------------------------------------
// The settings tab
// ---------------------------------------------------------------------------

/** The settings that are on or off: all but the tab stop width */
type ToggleSetting = Exclude<
  keyof InlineRpgToolsSettings,
  "inlineTabStopWidth"
>;

type ToggleDefinition = {
  setting: ToggleSetting;
  name: string;

  /** One line, or several lines shown one below the other */
  description: string | string[];
};

/** The toggles on the settings tab, from top to bottom */
const TOGGLES: ToggleDefinition[] = [
  {
    setting: "inlineEnabled",
    name: "Enable inline elements",
    description: [
      "Dynamic Counter — `1`, `1/10` (with clickable + and - buttons)",
      "Progress boxes — `boxes: 1/5`, `b:1/5` (clickable boxes)",
      "Ironsworn progress track — `dangerous: 8/40`, `epic: 0/40` (each click marks progress by rank)",
      "Progress clock — `clock: 1/6`, `c:1/6` (clickable countdown clock)",
      "Dice roller — any positive number of sides, e.g. `d3`, `d14`, `d100` (clickable dice rolls with advantage/modifiers)",
      "Tab stop — ` ` (alignment spacer)",
    ],
  },
  {
    setting: "inlineDice",
    name: "Enable inline dice",
    description: [
      "Dice rollers — `d20`, `2d6+3`, `4d6kh3`, `1d4!`, `3d6sa3`, `d20 >= 15`",
      "Cards and dominoes — `dC`, `3dC`, `dD`",
    ],
  },
  {
    setting: "inlineCount",
    name: "Enable inline counters",
    description: "Simple and limited counters — `5`, `3/10`",
  },
  {
    setting: "inlineTrack",
    name: "Enable inline progress tracks",
    description:
      "Progress boxes, circles and Ironsworn tracks — `boxes: 1/5`, `circles: 2/6`, `dangerous: 8/40`",
  },
  {
    setting: "inlineClock",
    name: "Enable inline clocks",
    description: "Progress clocks — `clock: 1/6`, `smclock: 1/4`",
  },
  {
    setting: "inlineSpace",
    name: "Enable inline tab stops",
    description: "Alignment spacers — ` `",
  },
  {
    setting: "inlineLocked",
    name: "Lock all inline elements",
    description:
      "Prevent dice, cards, dominoes, counters, progress tracks, and clocks from being changed, without adding ! to their markdown",
  },
  {
    setting: "inlineProgressHighlight",
    name: "Group progress boxes by five",
    description:
      "Leave a small gap after every 5th box, so long rows are easier to count",
  },
];

export class InlineRpgToolsSettingTab extends PluginSettingTab {
  plugin: InlineRpgToolsPlugin;

  constructor(app: App, plugin: InlineRpgToolsPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display(): void {
    const { containerEl } = this;

    containerEl.empty();

    new Setting(containerEl).setName("Inline RPG Elements").setHeading();

    for (const toggle of TOGGLES) {
      this.addToggle(containerEl, toggle);
    }

    this.addTabStopWidthSlider(containerEl);
  }

  private addToggle(
    containerEl: HTMLElement,
    { setting, name, description }: ToggleDefinition,
  ) {
    const descriptionContent = Array.isArray(description)
      ? createMultilineDescription(description)
      : description;

    new Setting(containerEl)
      .setName(name)
      .setDesc(descriptionContent)
      .addToggle((toggle) =>
        toggle
          .setValue(!!readSetting(this.plugin.settings, setting))
          .onChange(async (value) => {
            this.plugin.settings[setting] = value;
            await this.plugin.saveSettings();
          }),
      );
  }

  private addTabStopWidthSlider(containerEl: HTMLElement) {
    const defaultWidth = DEFAULT_SETTINGS.inlineTabStopWidth;

    new Setting(containerEl)
      .setName("Tab stop width")
      .setDesc(
        `How far each space in a tab stop jumps, in pixels. A larger number makes wider columns. The default is ${defaultWidth}.`,
      )
      .addSlider((slider) =>
        slider
          .setLimits(10, 100, 5)
          .setValue(readSetting(this.plugin.settings, "inlineTabStopWidth"))
          .setDynamicTooltip()
          .onChange(async (value) => {
            this.plugin.settings.inlineTabStopWidth = value;
            await this.plugin.saveSettings();
          }),
      );
  }
}

/** A setting description with one line per entry */
const createMultilineDescription = (lines: string[]): DocumentFragment => {
  const fragment = new DocumentFragment();

  for (const line of lines) {
    const lineEl = currentDocument().createElement("div");
    lineEl.textContent = line;
    fragment.append(lineEl);
  }

  return fragment;
};
