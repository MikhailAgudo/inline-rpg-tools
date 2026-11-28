import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ClockWidgetBase,
  CountLimitWidgetBase,
  CountWidgetBase,
  DiceWidgetBase,
  TrackWidgetBase,
} from "../src/inline/base";

type MockMenuItem = {
  title: string;
  click?: (event: MouseEvent) => void;
  submenu?: { items: Array<MockMenuItem | "separator"> };
};
type MockMenu = { items: Array<MockMenuItem | "separator"> };

const fire = (
  handler: ((event: MouseEvent) => unknown) | null,
  options: MouseEventInit = {},
) => {
  handler?.(new MouseEvent("click", options));
};

const menuItem = (title: string, menu?: MockMenu): MockMenuItem => {
  const activeMenu = menu ?? (globalThis as any).__lastObsidianMenu;
  const result = activeMenu?.items.find(
    (item: MockMenuItem | "separator") =>
      item !== "separator" && item.title === title,
  );
  if (!result || result === "separator") {
    throw new Error(`Missing menu item: ${title}`);
  }
  return result;
};

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("counter DOM interactions", () => {
  it("applies normal, shifted, and context-menu counter changes", () => {
    const counter = new CountWidgetBase({ originalText: "`5`" });
    const onChange = vi.fn();
    counter.generateDOM({ onChange });

    fire(counter.plusEl.onclick);
    fire(counter.minusEl.onclick, { shiftKey: true });
    fire(counter.plusEl.oncontextmenu);

    expect(counter.value).toBe(6);
    expect(counter.valueEl.innerText).toBe("6");
    expect(onChange).toHaveBeenCalledTimes(3);
  });

  it("enforces a counter maximum and supports conversion through its menu", () => {
    const counter = new CountLimitWidgetBase({ originalText: "`3/5`" });
    const onChange = vi.fn();
    counter.generateDOM({ onChange });

    fire(counter.plusEl.onclick, { shiftKey: true });
    expect(counter.value).toBe(5);

    fire(counter.minusEl.oncontextmenu);
    expect(counter.max).toBe(4);
    expect(counter.value).toBe(4);

    fire(counter.valueEl.oncontextmenu);
    menuItem("Make clock").click?.(new MouseEvent("click"));
    expect(counter.getText("`")).toBe("`clock: 4/4`");
    expect(onChange).toHaveBeenCalledTimes(3);
  });
});

describe("progress widget DOM interactions", () => {
  it("renders track segments and fills or clears through segment clicks", () => {
    const track = new TrackWidgetBase({
      originalText: "`boxes: 2/4`",
      highlight: true,
    });
    const onChange = vi.fn();
    track.generateDOM({ onChange });

    expect(track.el.classList.contains("srt-track-highlight")).toBe(true);
    expect(track.btnEls).toHaveLength(4);
    expect(track.btnEls.map((button) => button.classList.contains("active"))).toEqual([
      true,
      true,
      false,
      false,
    ]);

    fire(track.btnEls[2].onclick);
    expect(track.value).toBe(3);
    fire(track.btnEls[2].onclick);
    expect(track.value).toBe(2);
    fire(track.btnEls[3].onclick);
    expect(track.value).toBe(4);
    expect(track.btnEls.every((button) => button.classList.contains("active"))).toBe(
      true,
    );
    expect(onChange).toHaveBeenCalledTimes(3);
  });

  it("renders a clock face and advances or subtracts segments", () => {
    const clock = new ClockWidgetBase({ originalText: "`clock: 1/4`" });
    const onChange = vi.fn();
    clock.generateDOM({ onChange });

    expect(clock.svgEl.querySelectorAll("path")).toHaveLength(4);
    expect(clock.svgEl.querySelectorAll("circle")).toHaveLength(1);
    fire(clock.btnEl.onclick);
    expect(clock.value).toBe(2);
    fire(clock.btnEl.onclick, { shiftKey: true });
    expect(clock.value).toBe(1);
    expect(onChange).toHaveBeenCalledTimes(2);
  });
});

describe("dice DOM interactions", () => {
  it("rolls a die through its button and writes the resulting value once", async () => {
    vi.useFakeTimers();
    const outcomes = [0.2, 0.4];
    let rollIndex = 0;
    vi.spyOn(Math, "random").mockImplementation(
      () => outcomes[rollIndex++ % outcomes.length],
    );

    const dice = new DiceWidgetBase({ originalText: "`d6: 1`" });
    const onChange = vi.fn();
    dice.generateDOM({ onChange });

    fire(dice.valueEl.onclick);
    await vi.runAllTimersAsync();

    expect(dice.value).toBe(2);
    expect(dice.valueEl.innerText).toBe("2");
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("updates a color through the context menu and toggles the lock", () => {
    const dice = new DiceWidgetBase({ originalText: "`d20`" });
    const onChange = vi.fn();
    dice.generateDOM({ onChange });

    dice.el.oncontextmenu?.(new MouseEvent("contextmenu"));
    const colorMenu = menuItem("Color").submenu;
    menuItem("Red", colorMenu as MockMenu).click?.(new MouseEvent("click"));
    expect(dice.color).toBe("red");

    dice.el.oncontextmenu?.(new MouseEvent("contextmenu"));
    menuItem("Lock").click?.(new MouseEvent("click"));
    expect(dice.disabled).toBe(true);
    expect(dice.el.classList.contains("srt-dice-disabled")).toBe(true);
    expect(onChange).toHaveBeenCalledTimes(2);
  });
});
