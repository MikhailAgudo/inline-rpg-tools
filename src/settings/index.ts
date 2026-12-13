import { App, Setting, PluginSettingTab } from "obsidian";
import SoloToolkitPlugin from "../main";

export interface SoloToolkitSettings {
  /** Master switch for all inline elements */
  inlineCounters: boolean;
  inlineProgressHighlight: boolean;
  /** Dice rollers — `d20`, `2d6+3`, `4d6kh3` */
  inlineDice: boolean;
  /** Simple and limited counters — `5`, `3/10` */
  inlineCount: boolean;
  /** Progress tracks — `boxes: 1/5`, `circles: 2/6` */
  inlineTrack: boolean;
  /** Progress clocks — `clock: 1/6` */
  inlineClock: boolean;
  /** Tab stops — ` ` */
  inlineSpace: boolean;
  /** Lock every interactive inline element without changing markdown */
  inlineLocked: boolean;
}

export const DEFAULT_SETTINGS: SoloToolkitSettings = {
  inlineCounters: true,
  inlineProgressHighlight: true,
  inlineDice: true,
  inlineCount: true,
  inlineTrack: true,
  inlineClock: true,
  inlineSpace: true,
  inlineLocked: false,
};

export type InlineElementKind = "dice" | "count" | "track" | "clock" | "space";

const KIND_SETTING: Record<InlineElementKind, keyof SoloToolkitSettings> = {
  dice: "inlineDice",
  count: "inlineCount",
  track: "inlineTrack",
  clock: "inlineClock",
  space: "inlineSpace",
};

/** Whether inline elements are enabled at all (master switch) */
export const isInlineEnabled = (
  settings: Partial<SoloToolkitSettings> | undefined,
): boolean => !!settings?.inlineCounters;

/** Whether a specific inline element type is enabled (missing values use defaults) */
export const isInlineKindEnabled = (
  settings: Partial<SoloToolkitSettings> | undefined,
  kind: InlineElementKind,
): boolean => {
  if (!isInlineEnabled(settings)) return false;
  const key = KIND_SETTING[kind];
  const value = settings?.[key];
  return value === undefined ? (DEFAULT_SETTINGS[key] as boolean) : !!value;
};

/** Whether all interactive inline elements are locked globally */
export const isInlineLocked = (
  settings: Partial<SoloToolkitSettings> | undefined,
): boolean => !!settings?.inlineLocked;

/** A signature of every setting that affects how inline widgets are rendered */
export const inlineSettingsSignature = (
  settings: Partial<SoloToolkitSettings> | undefined,
): string =>
  [
    isInlineEnabled(settings),
    settings?.inlineProgressHighlight ?? true,
    isInlineKindEnabled(settings, "dice"),
    isInlineKindEnabled(settings, "count"),
    isInlineKindEnabled(settings, "track"),
    isInlineKindEnabled(settings, "clock"),
    isInlineKindEnabled(settings, "space"),
    isInlineLocked(settings),
  ].join(",");

export class SoloToolkitSettingTab extends PluginSettingTab {
  plugin: SoloToolkitPlugin;

  constructor(app: App, plugin: SoloToolkitPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  private addBooleanSetting(
    containerEl: HTMLElement,
    key: keyof SoloToolkitSettings,
    name: string,
    desc: string | DocumentFragment,
  ) {
    new Setting(containerEl)
      .setName(name)
      .setDesc(desc)
      .addToggle((toggle) =>
        toggle
          .setValue(
            this.plugin.settings[key] === undefined
              ? DEFAULT_SETTINGS[key]
              : !!this.plugin.settings[key],
          )
          .onChange(async (value) => {
            this.plugin.settings[key] = value;
            await this.plugin.saveSettings();
          }),
      );
  }

  display(): void {
    const { containerEl } = this;

    containerEl.empty();

    new Setting(containerEl).setName("Inline RPG Elements").setHeading();

    this.addBooleanSetting(
      containerEl,
      "inlineCounters",
      "Enable inline elements",
      newDesc(
        "Dynamic Counter — `1`, `1/10` (with clickable + and - buttons)",
        "Progress boxes — `boxes: 1/5`, `b:1/5` (clickable boxes)",
        "Progress clock — `clock: 1/6`, `c:1/6` (clickable countdown clock)",
        "Dice roller — any positive number of sides, e.g. `d3`, `d14`, `d100` (clickable dice rolls with advantage/modifiers)",
        "Tab stop — ` ` (alignment spacer)",
      ),
    );

    this.addBooleanSetting(
      containerEl,
      "inlineDice",
      "Enable inline dice",
      "Dice rollers — `d20`, `2d6+3`, `4d6kh3`, `1d4!`, `3d6sa3`, `d20 >= 15`",
    );

    this.addBooleanSetting(
      containerEl,
      "inlineCount",
      "Enable inline counters",
      "Simple and limited counters — `5`, `3/10`",
    );

    this.addBooleanSetting(
      containerEl,
      "inlineTrack",
      "Enable inline progress tracks",
      "Progress boxes and circles — `boxes: 1/5`, `circles: 2/6`",
    );

    this.addBooleanSetting(
      containerEl,
      "inlineClock",
      "Enable inline clocks",
      "Progress clocks — `clock: 1/6`, `smclock: 1/4`",
    );

    this.addBooleanSetting(
      containerEl,
      "inlineSpace",
      "Enable inline tab stops",
      "Alignment spacers — ` `",
    );

    this.addBooleanSetting(
      containerEl,
      "inlineLocked",
      "Lock all inline elements",
      "Prevent dice, counters, progress tracks, and clocks from being changed, without adding ! to their markdown",
    );

    this.addBooleanSetting(
      containerEl,
      "inlineProgressHighlight",
      "Mark every 5th progress box",
      "Highlight every 5th box in progress boxes for easier readability",
    );
  }
}

const newDesc = (...lines: string[]) => {
  const el = new DocumentFragment();

  for (const line of lines) {
    const lineEl = (typeof activeDocument !== "undefined" ? activeDocument : document).createElement("div");
    lineEl.textContent = line;
    el.append(lineEl);
  }

  return el;
};
