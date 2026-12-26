/**
 * Inline RPG Tools: dice, counters, progress tracks, clocks and tab stops,
 * written as inline code in your notes.
 *
 * A map of the code:
 *
 *   main.ts                    The plugin: loads the settings and registers
 *                              everything with Obsidian.
 *   settings/                  The settings, their defaults, the settings tab.
 *   inline/registry.ts         The list of inline element types. Start here.
 *   inline/widgets/            One class per element type: reads its
 *                              markdown, draws it, and writes changes back.
 *   inline/live/               Live Preview (editing): CodeMirror widgets.
 *   inline/read/               Reading view: replaces rendered inline code.
 *   utils/dice-formula.ts      Dice formula syntax and rolling.
 *   utils/replace-in-file.ts   Saves a change from Reading view to the file.
 *   icons/                     Dice icons.
 *   styles/                    The widgets' styles.
 */

import { EditorView } from "@codemirror/view";
import { MarkdownView, Plugin } from "obsidian";
import { registerIcons, unregisterIcons } from "./icons";
import {
  createLivePreviewExtension,
  refreshInlineWidgets,
} from "./inline/live";
import { createReadingViewPostProcessor } from "./inline/read";
import { applyTabStopWidth, clearTabStopWidth } from "./inline/widgets";
import {
  DEFAULT_SETTINGS,
  InlineRpgToolsSettings,
  InlineRpgToolsSettingTab,
  upgradeSavedSettings,
} from "./settings";

export default class InlineRpgToolsPlugin extends Plugin {
  /** Starts as the defaults; `loadSettings` adds the saved settings */
  settings: InlineRpgToolsSettings = { ...DEFAULT_SETTINGS };

  async onload() {
    await this.loadSettings();

    registerIcons();
    applyTabStopWidth(this.settings.inlineTabStopWidth);

    // Reading view
    this.registerMarkdownPostProcessor(createReadingViewPostProcessor(this));

    // Live Preview
    this.registerEditorExtension(createLivePreviewExtension(this));

    this.addSettingTab(new InlineRpgToolsSettingTab(this.app, this));
  }

  onunload() {
    unregisterIcons();
    clearTabStopWidth();
  }

  async loadSettings() {
    const savedSettings = await this.loadData();

    this.settings = Object.assign(
      {},
      DEFAULT_SETTINGS,
      upgradeSavedSettings(savedSettings),
    );
  }

  async saveSettings() {
    await this.saveData(this.settings);
    applyTabStopWidth(this.settings.inlineTabStopWidth);
    this.refreshViews();
  }

  /**
   * Draw the inline elements of every open note again, so a settings change
   * shows right away in both Live Preview and Reading view.
   */
  refreshViews() {
    const workspace = this.app?.workspace;
    if (!workspace) {
      return;
    }

    try {
      const leaves = workspace.getLeavesOfType?.("markdown") ?? [];

      for (const leaf of leaves) {
        const view = leaf.view;
        if (!(view instanceof MarkdownView)) {
          continue;
        }

        // Live Preview: tell the view plugin to read the settings again
        const editorView = (view.editor as unknown as { cm?: EditorView })?.cm;
        editorView?.dispatch?.({ effects: refreshInlineWidgets.of(null) });

        // Reading view: render the note again
        view.previewMode?.rerender?.(true);
      }
    } catch (_error) {
      // Not worth failing over: the next render picks up the new settings
    }
  }
}
