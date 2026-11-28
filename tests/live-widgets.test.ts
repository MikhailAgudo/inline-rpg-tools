import { Text } from "@codemirror/state";
import { describe, expect, it, vi } from "vitest";
import { ClockWidget } from "../src/inline/live/clock";
import { CountLimitWidget } from "../src/inline/live/countlimit";
import { CountWidget } from "../src/inline/live/count";
import { DiceWidget } from "../src/inline/live/dice";
import { SpaceWidget } from "../src/inline/live/space";
import { TrackWidget } from "../src/inline/live/track";

const node = (from: number, to: number) => ({ from, to }) as any;

const liveWidgetFactories = [
  {
    name: "dice",
    text: "`d20`",
    create: (originalNode: any, originalText: string) =>
      new DiceWidget({ originalNode, originalText }),
  },
  {
    name: "count",
    text: "`1`",
    create: (originalNode: any, originalText: string) =>
      new CountWidget({ originalNode, originalText }),
  },
  {
    name: "limited counter",
    text: "`1/4`",
    create: (originalNode: any, originalText: string) =>
      new CountLimitWidget({ originalNode, originalText }),
  },
  {
    name: "track",
    text: "`boxes: 1/4`",
    create: (originalNode: any, originalText: string) =>
      new TrackWidget({ originalNode, originalText, highlight: true }),
  },
  {
    name: "clock",
    text: "`clock: 1/4`",
    create: (originalNode: any, originalText: string) =>
      new ClockWidget({ originalNode, originalText }),
  },
  {
    name: "spacer",
    text: "` `",
    create: (originalNode: any, originalText: string) =>
      new SpaceWidget({
        originalNode,
        originalText,
        initialWidth: 0,
        updateInitialWidth: () => undefined,
      }),
  },
];

describe("live preview widget wrappers", () => {
  it.each(liveWidgetFactories)(
    "reuses an unchanged $name widget and updates its node",
    ({ text, create }) => {
      const firstNode = node(0, 3);
      const nextNode = node(5, 8);
      const current = create(firstNode, text);
      const same = create(nextNode, text);

      expect(current.eq(same as any)).toBe(true);
      expect(current.node).toBe(nextNode);
    },
  );

  it("treats a changed progress highlight setting as a changed track widget", () => {
    const current = new TrackWidget({
      originalNode: node(0, 12),
      originalText: "`boxes: 1/4`",
      highlight: true,
    });
    const next = new TrackWidget({
      originalNode: node(0, 12),
      originalText: "`boxes: 1/4`",
      highlight: false,
    });

    expect(current.eq(next)).toBe(false);
  });

  it("writes a changed live counter value back into its wrapped source span", () => {
    const view = {
      state: { doc: Text.of(["`1`"]) },
      dispatch: vi.fn(),
    } as any;
    const counter = new CountWidget({
      originalNode: node(0, 3),
      originalText: "`1`",
    });

    counter.base.value = 2;
    counter.updateDoc(view);

    expect(view.dispatch).toHaveBeenCalledWith({
      changes: [{ from: 0, to: 3, insert: "`2`" }],
    });
  });

  it("connects a live widget click to its CodeMirror update callback", () => {
    const view = {
      state: { doc: Text.of(["`1`"]) },
      dispatch: vi.fn(),
    } as any;
    const counter = new CountWidget({
      originalNode: node(0, 3),
      originalText: "`1`",
    });

    const dom = counter.toDOM(view);
    (dom.querySelectorAll("button")[1] as HTMLButtonElement).click();

    expect(view.dispatch).toHaveBeenCalledWith({
      changes: [{ from: 0, to: 3, insert: "`2`" }],
    });
  });
});
