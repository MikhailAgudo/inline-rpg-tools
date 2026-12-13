import { describe, expect, it, vi } from "vitest";
import { EditorSelection, EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
const { syntaxTreeMock } = vi.hoisted(() => ({ syntaxTreeMock: vi.fn() }));
vi.mock("@codemirror/language", async () => {
  const actual = await vi.importActual<any>("@codemirror/language");
  return { ...actual, syntaxTree: syntaxTreeMock };
});
import { editorLivePreviewField, TFile } from "obsidian";
import { refreshInlineWidgets, soloToolkitExtension } from "../src/inline/live";
import { soloToolkitPostprocessor } from "../src/inline/read";
import { CountWidgetBase, CountLimitWidgetBase, TrackWidgetBase, ClockWidgetBase, COUNT_REGEX, COUNT_LIMIT_REGEX, TRACK_REGEX, CLOCK_REGEX, DICE_REGEX } from "../src/inline/base";
import { SoloToolkitSettingTab } from "../src/settings";

const menuItem = (title: string, menu?: any) => (menu ?? (globalThis as any).__lastObsidianMenu).items.find((i: any) => i !== "separator" && i.title === title);
const ev = (o: any = {}) => new MouseEvent("click", o);

describe("inline element locks", () => {
  it("regexes", () => {
    for (const [r, t] of [[COUNT_REGEX, "`!5`"], [COUNT_LIMIT_REGEX, "`!3/10`"], [TRACK_REGEX, "`!boxes: 1/5`"], [CLOCK_REGEX, "`!clock: 1/6`"], [CLOCK_REGEX, "`!smclock: 1/6`"]] as any)
      expect(r.test(t)).toBe(true);
    for (const t of ["`!5`", "`!3/10`", "`!boxes: 1/5`", "`!clock: 1/6`"]) expect(DICE_REGEX.test(t)).toBe(false);
  });
  it("count", () => {
    const c = new CountWidgetBase({ originalText: "`!5`" });
    const onChange = vi.fn();
    c.generateDOM({ onChange });
    c.plusEl.onclick!(ev()); c.minusEl.oncontextmenu!(ev());
    expect(c.value).toBe(5); expect(onChange).not.toHaveBeenCalled();
    expect(c.el.classList.contains("srt-count-disabled")).toBe(true);
    expect(c.getText("`")).toBe("`!5`");
    c.valueEl.oncontextmenu!(ev());
    menuItem("Lock").click(ev());
    expect(c.getText("`")).toBe("`5`"); expect(c.el.classList.contains("srt-count-disabled")).toBe(false);
    c.plusEl.oncontextmenu!(ev()); expect(c.value).toBe(15);
  });
  it("countlimit", () => {
    const c = new CountLimitWidgetBase({ originalText: "`!3/10`" });
    const onChange = vi.fn();
    c.generateDOM({ onChange });
    c.plusEl.onclick!(ev()); c.plusEl.oncontextmenu!(ev());
    c.valueEl.oncontextmenu!(ev());
    menuItem("Reset").click(ev()); menuItem("Add max").submenu.items[0].click(ev());
    expect([c.value, c.max]).toEqual([3, 10]); expect(onChange).not.toHaveBeenCalled();
    menuItem("Make clock").click(ev());
    expect(c.getText("`")).toBe("`!clock: 3/10`");
    expect(c.el.classList.contains("srt-count-disabled")).toBe(true);
  });
  it("track/clock", () => {
    const t = new TrackWidgetBase({ originalText: "`!boxes: 1/5`", highlight: true });
    t.generateDOM({}); t.btnEls[3].onclick!(ev()); expect(t.value).toBe(1);
    expect(t.el.classList.contains("srt-track-disabled")).toBe(true);
    expect(t.getText("`")).toBe("`!boxes: 1/5`");
    const k = new ClockWidgetBase({ originalText: "`!smclock: 1/6`" });
    k.generateDOM({}); k.btnEl.onclick!(ev()); expect(k.value).toBe(1);
    expect(k.size).toBe(40);
    expect(k.getText("`")).toBe("`!clock,40: 1/6`");
    k.btnEl.oncontextmenu!(ev()); menuItem("Lock").click(ev());
    k.btnEl.onclick!(ev()); expect(k.value).toBe(2);
    const g = new ClockWidgetBase({ originalText: "`clock: 1/6`", locked: true });
    g.generateDOM({}); g.btnEl.onclick!(ev()); expect(g.value).toBe(1);
    expect(g.el.classList.contains("srt-clock-disabled")).toBe(true);
    expect(g.getText("`")).toBe("`clock: 1/6`");
  });
});

describe("inline element settings", () => {
  it("tab", async () => {
    const plugin: any = { settings: { inlineCounters: true, inlineProgressHighlight: true }, saveSettings: vi.fn() };
    const tab = new SoloToolkitSettingTab({} as any, plugin);
    tab.display();
    const toggles = (tab.containerEl as any).__obsidianSettings.filter((x: any) => x.toggles.length);
    expect(toggles.map((x: any) => x.toggles[0].value)).toEqual([true, true, true, true, true, true, false, true]);
    await toggles[1].toggles[0].onChangeCb(false);
    expect(plugin.settings.inlineDice).toBe(false);
    expect(plugin.saveSettings).toHaveBeenCalledTimes(1);
  });
  it("read", () => {
    const vault = { getAbstractFileByPath: () => new TFile("n.md"), process: vi.fn() };
    const plugin: any = { settings: { inlineCounters: true, inlineDice: false, inlineLocked: true }, app: { vault } };
    const c = document.createElement("p");
    c.innerHTML = "<code>d6</code> <code>2</code> <code>clock:1/4</code>";
    soloToolkitPostprocessor(plugin)(c, { sourcePath: "n.md", getSectionInfo: () => ({ lineStart: 0, lineEnd: 0 }) } as any);
    expect(c.querySelectorAll("code")).toHaveLength(1);
    expect(c.querySelector(".srt-count-disabled")).not.toBeNull();
    expect(c.querySelector(".srt-clock-disabled")).not.toBeNull();
  });
  it("live rerender", () => {
    const doc = "`d20` `3` `clock: 1/4` x";
    syntaxTreeMock.mockImplementation((state: EditorState) => {
      const nodes: any[] = []; const re = /`[^`]*`/g; let m;
      while ((m = re.exec(state.doc.toString()))) nodes.push({ from: m.index, to: m.index + m[0].length });
      return { iterate: ({ enter }: any) => nodes.forEach((n) => enter({ ...n, type: { name: "inline-code" }, node: n })) };
    });
    const settings: any = { inlineCounters: true, inlineProgressHighlight: true };
    const ext = soloToolkitExtension({ settings } as any);
    const state = EditorState.create({ doc, selection: EditorSelection.single(doc.length), extensions: [editorLivePreviewField, ext] });
    const view = new EditorView({ state, parent: document.body.appendChild(document.createElement("div")) });
    const p: any = view.plugin(ext);
    const count = () => { let n = 0; p.decorations.between(0, 1e9, () => { n++; }); return n; };
    expect(count()).toBe(3);
    settings.inlineDice = false; view.dispatch({ effects: refreshInlineWidgets.of(null) });
    expect(count()).toBe(2);
    settings.inlineLocked = true; view.dispatch({ effects: refreshInlineWidgets.of(null) });
    const ws: any[] = []; p.decorations.between(0, 1e9, (_f: any, _t: any, v: any) => { ws.push(v.spec.widget); });
    expect(ws.every((w) => w.locked)).toBe(true);
    view.destroy();
  });
});
