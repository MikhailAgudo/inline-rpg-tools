import { MarkdownView, Plugin } from "obsidian";
import { EditorView } from "@codemirror/view";
import { registerIcons, unregisterIcons } from "./icons";
import {
  SoloToolkitSettingTab,
  SoloToolkitSettings,
  DEFAULT_SETTINGS,
} from "./settings";
import { refreshInlineWidgets, soloToolkitExtension } from "./inline/live";
import { soloToolkitPostprocessor } from "./inline/read";

export default class SoloToolkitPlugin extends Plugin {
  settings: SoloToolkitSettings;

  async onload() {
    await this.loadSettings();

    registerIcons();

    this.registerMarkdownPostProcessor(soloToolkitPostprocessor(this));
    this.registerEditorExtension(soloToolkitExtension(this));

    this.addSettingTab(new SoloToolkitSettingTab(this.app, this));
  }

  onunload() {
    unregisterIcons();
  }

  async loadSettings() {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
  }

  async saveSetting(setting: Partial<SoloToolkitSettings>) {
    Object.assign(this.settings, setting);
    return this.saveSettings();
  }

  async saveSettings() {
    await this.saveData(this.settings);
    this.refreshViews();
  }

  /**
   * Re-render inline elements in every open note so that setting changes
   * apply immediately in both Live Preview and Reading view.
   */
  refreshViews() {
    const workspace = this.app?.workspace;
    if (!workspace) return;

    try {
      const leaves = workspace.getLeavesOfType?.("markdown") ?? [];
      for (const leaf of leaves) {
        const view = leaf.view;
        if (!(view instanceof MarkdownView)) continue;

        // Live Preview: tell the view plugin to re-read the settings
        const cm = (view.editor as unknown as { cm?: EditorView })?.cm;
        cm?.dispatch?.({ effects: refreshInlineWidgets.of(null) });

        // Reading view
        view.previewMode?.rerender?.(true);
      }
    } catch (e) {
      // Ignore refresh failures; the next render will pick up new settings
    }
  }
}
