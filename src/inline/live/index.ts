/**
 * Live Preview: widgets in place of our inline code while editing a note.
 * See view-plugin.ts for how it works.
 */

import { ViewPlugin } from "@codemirror/view";
import { InlineRpgToolsSettings } from "../../settings";
import { InlineWidgetsViewPlugin } from "./view-plugin";

export { refreshInlineWidgets } from "./view-plugin";

/**
 * The CodeMirror extension to register with `registerEditorExtension`.
 * It reads the plugin's settings each time it rebuilds the widgets.
 */
export const createLivePreviewExtension = (plugin: {
  settings: Partial<InlineRpgToolsSettings>;
}) =>
  ViewPlugin.define(
    (view) => new InlineWidgetsViewPlugin(view, () => plugin.settings),
    { decorations: (viewPlugin) => viewPlugin.decorations },
  );
