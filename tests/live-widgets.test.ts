import { Text } from "@codemirror/state";
import { describe, expect, it, vi } from "vitest";
import {
  LivePreviewTabStop,
  LivePreviewWidget,
} from "../src/inline/live/widgets";
import {
  ClockWidget,
  CounterWidget,
  DiceWidget,
  InteractiveWidget,
  LimitedCounterWidget,
  TrackWidget,
} from "../src/inline/widgets";

const range = (from: number, to: number) => ({ from, to });

const liveWidget = (
  widget: InteractiveWidget,
  markdown: string,
  sourceRange = range(0, markdown.length),
  markEveryFifth = true,
) =>
  new LivePreviewWidget({
    widget,
    range: sourceRange,
    markdown,
    lockedBySettings: false,
    markEveryFifth,
  });

const liveWidgetFactories = [
  {
    name: "dice",
    text: "`d20`",
    create: (sourceRange: any, markdown: string) =>
      liveWidget(new DiceWidget({ markdown }), markdown, sourceRange),
  },
  {
    name: "count",
    text: "`1`",
    create: (sourceRange: any, markdown: string) =>
      liveWidget(new CounterWidget({ markdown }), markdown, sourceRange),
  },
  {
    name: "limited counter",
    text: "`1/4`",
    create: (sourceRange: any, markdown: string) =>
      liveWidget(new LimitedCounterWidget({ markdown }), markdown, sourceRange),
  },
  {
    name: "track",
    text: "`boxes: 1/4`",
    create: (sourceRange: any, markdown: string) =>
      liveWidget(
        new TrackWidget({ markdown, markEveryFifth: true }),
        markdown,
        sourceRange,
      ),
  },
  {
    name: "clock",
    text: "`clock: 1/4`",
    create: (sourceRange: any, markdown: string) =>
      liveWidget(new ClockWidget({ markdown }), markdown, sourceRange),
  },
  {
    name: "spacer",
    text: "` `",
    create: (sourceRange: any, markdown: string) =>
      new LivePreviewTabStop({
        range: sourceRange,
        markdown,
        initialWidth: 0,
        updateInitialWidth: () => undefined,
      }),
  },
];

describe("live preview widget wrappers", () => {
  it.each(liveWidgetFactories)(
    "reuses an unchanged $name widget and updates its range",
    ({ text, create }) => {
      const firstRange = range(0, 3);
      const nextRange = range(5, 8);
      const current = create(firstRange, text);
      const same = create(nextRange, text);

      expect(current.eq(same as any)).toBe(true);
      expect(current.range).toBe(nextRange);
    },
  );

  it("treats a changed progress highlight setting as a changed track widget", () => {
    const markdown = "`boxes: 1/4`";
    const current = liveWidget(
      new TrackWidget({ markdown, markEveryFifth: true }),
      markdown,
      range(0, 12),
      true,
    );
    const next = liveWidget(
      new TrackWidget({ markdown, markEveryFifth: false }),
      markdown,
      range(0, 12),
      false,
    );

    expect(current.eq(next)).toBe(false);
  });

  it("writes a changed live counter value back into its wrapped source span", () => {
    const view = {
      state: { doc: Text.of(["`1`"]) },
      dispatch: vi.fn(),
    } as any;
    const counter = new CounterWidget({ markdown: "`1`" });
    const widget = liveWidget(counter, "`1`", range(0, 3));

    counter.value = 2;
    widget.saveToDocument(view);

    expect(view.dispatch).toHaveBeenCalledWith({
      changes: [{ from: 0, to: 3, insert: "`2`" }],
    });
  });

  it("connects a live widget click to its CodeMirror update callback", () => {
    const view = {
      state: { doc: Text.of(["`1`"]) },
      dispatch: vi.fn(),
    } as any;
    const widget = liveWidget(
      new CounterWidget({ markdown: "`1`" }),
      "`1`",
      range(0, 3),
    );

    const dom = widget.toDOM(view);
    (dom.querySelectorAll("button")[1] as HTMLButtonElement).click();

    expect(view.dispatch).toHaveBeenCalledWith({
      changes: [{ from: 0, to: 3, insert: "`2`" }],
    });
  });
});
