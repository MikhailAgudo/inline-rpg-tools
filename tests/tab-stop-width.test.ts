/**
 * The "Tab stop width" setting: how far apart the columns are.
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  applyTabStopWidth,
  clearTabStopWidth,
} from "../src/inline/widgets/tab-stop";
import { DEFAULT_SETTINGS, InlineRpgToolsSettingTab } from "../src/settings";

const VARIABLE = "--srt-tab-stop-width";

const currentWidth = () => document.body.style.getPropertyValue(VARIABLE);

afterEach(clearTabStopWidth);

describe("tab stop width setting", () => {
  it("has a slider on the settings tab that saves the new width", async () => {
    const plugin = {
      settings: { ...DEFAULT_SETTINGS },
      saveSettings: vi.fn(async () => undefined),
    };
    const tab = new InlineRpgToolsSettingTab({} as any, plugin as any);
    tab.display();

    const settings = (tab.containerEl as any).__obsidianSettings;
    const [slider] = settings.flatMap((setting: any) => setting.sliders);
    expect(slider.value).toBe(30);

    await slider.onChangeCb(50);
    expect(plugin.settings.inlineTabStopWidth).toBe(50);
    expect(plugin.saveSettings).toHaveBeenCalledTimes(1);
  });

  it("reaches the styles through a CSS variable", () => {
    applyTabStopWidth(50);
    expect(currentWidth()).toBe("50px");

    clearTabStopWidth();
    expect(currentWidth()).toBe("");
  });

  it("has the same name and default width in the styles", () => {
    const scss = readFileSync(
      resolve(__dirname, "../src/styles/plugin.scss"),
      "utf8",
    );

    expect(scss).toContain(
      `tab-size: var(${VARIABLE}, ${DEFAULT_SETTINGS.inlineTabStopWidth}px);`,
    );
  });
});
