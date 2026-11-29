import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ClockWidgetBase,
  CountLimitWidgetBase,
  CountWidgetBase,
  DiceWidgetBase,
  SpaceWidgetBase,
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
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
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

  it("applies clock context-menu actions for values, color, size, and edit", () => {
    const clock = new ClockWidgetBase({ originalText: "`clock,red,40: 2/6`" });
    const onChange = vi.fn();
    const onFocus = vi.fn();
    clock.generateDOM({ onChange, onFocus });

    clock.btnEl.oncontextmenu?.(new MouseEvent("contextmenu"));
    menuItem("Advance").click?.(new MouseEvent("click"));
    expect(clock.value).toBe(3);
    menuItem("Subtract").click?.(new MouseEvent("click"));
    expect(clock.value).toBe(2);
    menuItem("Fill").click?.(new MouseEvent("click"));
    expect(clock.value).toBe(6);
    menuItem("Reset").click?.(new MouseEvent("click"));
    expect(clock.value).toBe(0);

    const colorMenu = menuItem("Color").submenu as MockMenu;
    menuItem("Blue", colorMenu).click?.(new MouseEvent("click"));
    expect(clock.color).toBe("blue");

    const sizeMenu = menuItem("Size").submenu as MockMenu;
    menuItem("Large", sizeMenu).click?.(new MouseEvent("click"));
    expect(clock.size).toBe(80);
    menuItem("Increase", sizeMenu).click?.(new MouseEvent("click"));
    expect(clock.size).toBe(88);
    menuItem("Decrease", sizeMenu).click?.(new MouseEvent("click"));
    expect(clock.size).toBe(80);
    menuItem("Default", sizeMenu).click?.(new MouseEvent("click"));
    expect(clock.size).toBe(50);
    menuItem("Small", sizeMenu).click?.(new MouseEvent("click"));
    expect(clock.size).toBe(40);

    menuItem("Edit").click?.(new MouseEvent("click"));

    expect(onChange).toHaveBeenCalledTimes(10);
    expect(onFocus).toHaveBeenCalledTimes(1);
  });

  it("applies track context-menu actions for values, color, size, shape, and edit", () => {
    const track = new TrackWidgetBase({
      originalText: "`circles: 1/4`",
      highlight: true,
    });
    const onChange = vi.fn();
    const onFocus = vi.fn();
    track.generateDOM({ onChange, onFocus });

    track.el.oncontextmenu?.(new MouseEvent("contextmenu"));
    menuItem("Advance").click?.(new MouseEvent("click"));
    expect(track.value).toBe(2);
    menuItem("Subtract").click?.(new MouseEvent("click"));
    expect(track.value).toBe(1);
    menuItem("Fill").click?.(new MouseEvent("click"));
    expect(track.value).toBe(4);
    menuItem("Reset").click?.(new MouseEvent("click"));
    expect(track.value).toBe(0);

    const colorMenu = menuItem("Color").submenu as MockMenu;
    menuItem("Red", colorMenu).click?.(new MouseEvent("click"));
    expect(track.color).toBe("red");

    const sizeMenu = menuItem("Size").submenu as MockMenu;
    menuItem("Large", sizeMenu).click?.(new MouseEvent("click"));
    expect(track.size).toBe(38);
    menuItem("Increase", sizeMenu).click?.(new MouseEvent("click"));
    expect(track.size).toBe(46);
    menuItem("Decrease", sizeMenu).click?.(new MouseEvent("click"));
    expect(track.size).toBe(38);
    menuItem("Default", sizeMenu).click?.(new MouseEvent("click"));
    expect(track.size).toBe(22);
    menuItem("Small", sizeMenu).click?.(new MouseEvent("click"));
    expect(track.size).toBe(16);

    const shapeMenu = menuItem("Shape").submenu as MockMenu;
    menuItem("Box", shapeMenu).click?.(new MouseEvent("click"));
    expect(track.shape).toBe("boxes");
    menuItem("Circle", shapeMenu).click?.(new MouseEvent("click"));
    expect(track.shape).toBe("circles");

    menuItem("Edit").click?.(new MouseEvent("click"));

    expect(onChange).toHaveBeenCalledTimes(12);
    expect(onFocus).toHaveBeenCalledTimes(1);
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

  it.each([
    [2, 16],
    [3, 3],
    [4, 3],
    [5, 6],
    [6, 4],
    [7, 5],
    [8, 4],
    [9, 9],
    [10, 4],
    [12, 5],
    [14, 8],
    [16, 8],
    [20, 6],
    [24, 8],
    [30, 10],
    [100, 4],
  ])("generates a %i-sided die outline with %i vertices", (sides, vertices) => {
    const dice = new DiceWidgetBase({ originalText: `\`d${sides}: 1\`` });
    dice.generateDOM({});

    const path = dice.svgEl.querySelector("path");
    const pathData = path?.getAttribute("d") ?? "";
    const vertexCount = (pathData.match(/L/g) ?? []).length + 1;

    expect(pathData.startsWith("M")).toBe(true);
    expect(pathData.endsWith("Z")).toBe(true);
    expect(vertexCount).toBe(vertices);
  });

  it("uses distinct inset geometry for d10 and d100 outlines", () => {
    const d10 = new DiceWidgetBase({ originalText: "`d10: 1`" });
    const d100 = new DiceWidgetBase({ originalText: "`d100: 1`" });
    d10.generateDOM({});
    d100.generateDOM({});

    expect(d10.svgEl.querySelector("path")?.getAttribute("d")).not.toBe(
      d100.svgEl.querySelector("path")?.getAttribute("d"),
    );
  });

  it("generates a four-vertex outline for Fudge dice", () => {
    const dice = new DiceWidgetBase({ originalText: "`dF: -1`" });
    dice.generateDOM({});

    const pathData = dice.svgEl.querySelector("path")?.getAttribute("d") ?? "";
    expect((pathData.match(/L/g) ?? []).length + 1).toBe(4);
  });

  it.each([
    [-1, "-"],
    [0, " "],
    [1, "+"],
    [-2, "-2"],
    [2, "+2"],
  ])("formats a Fudge die value of %i as %j", (value, label) => {
    const dice = new DiceWidgetBase({ originalText: `\`dF: ${value}\`` });
    dice.generateDOM({});

    expect(dice.valueEl.innerText).toBe(label);
  });

  it.each([
    ["a", 5],
    ["d", 1],
  ])("uses %s advantage to select a roll and then adds its modifier", async (mode, expected) => {
    vi.useFakeTimers();
    const outcomes = [0, 0.8];
    let index = 0;
    vi.spyOn(Math, "random").mockImplementation(
      () => outcomes[index++ % outcomes.length],
    );

    const dice = new DiceWidgetBase({
      originalText: `\`2d6/${mode}+2: 1\``,
    });
    const onChange = vi.fn();
    dice.generateDOM({ onChange });
    fire(dice.valueEl.onclick);
    await vi.runAllTimersAsync();

    expect(dice.rolls.slice(0, 2)).toEqual([1, 5]);
    expect(dice.value).toBe(expected + 2);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("renders and focuses the explicit dice label", () => {
    const dice = new DiceWidgetBase({ originalText: "`2d6+3,show: 7`" });
    const onFocus = vi.fn();
    dice.generateDOM({ onFocus });

    const label = dice.el.querySelector(".srt-dice-size") as HTMLElement;
    expect(label).not.toBeNull();
    expect(label.textContent).toBe("2d6+3 = ");

    fire(label.onclick);
    expect(onFocus).toHaveBeenCalledTimes(1);
  });
});

describe("spacer DOM behavior", () => {
  it("retries until the spacer has a layout position, then saves its width", async () => {
    vi.useFakeTimers();
    const saved: number[] = [];
    const space = new SpaceWidgetBase({
      originalText: "`   `",
      initialWidth: 0,
      updateInitialWidth: (width) => saved.push(width),
    });
    space.generateDOM({});
    Object.defineProperty(space.el, "offsetLeft", {
      configurable: true,
      get: () => 7,
    });

    await vi.advanceTimersByTimeAsync(2);

    expect(space.width).toBe(83);
    expect(space.el.style.width).toBe("83px");
    expect(space.el.style.minWidth).toBe("2px");
    expect(saved).toEqual([83]);
  });

  it("uses the fallback width after all layout retries return zero", async () => {
    vi.useFakeTimers();
    const saved: number[] = [];
    const space = new SpaceWidgetBase({
      originalText: "`  `",
      initialWidth: 0,
      updateInitialWidth: (width) => saved.push(width),
    });
    space.generateDOM({});

    await vi.runAllTimersAsync();

    expect(space.width).toBe(50);
    expect(space.el.style.width).toBe("50px");
    expect(saved).toEqual([50]);
  });

  it("retries when observed space DOM is attached to the document", () => {
    let onMutation: MutationCallback | undefined;
    const observe = vi.fn();
    const disconnect = vi.fn();
    vi.stubGlobal(
      "MutationObserver",
      class {
        constructor(callback: MutationCallback) {
          onMutation = callback;
        }
        observe = observe;
        disconnect = disconnect;
      },
    );

    const saved: number[] = [];
    const space = new SpaceWidgetBase({
      originalText: "` `",
      initialWidth: 0,
      updateInitialWidth: (width) => saved.push(width),
    });
    space.generateDOM({ observe: true });
    Object.defineProperty(space.el, "offsetLeft", {
      configurable: true,
      get: () => 6,
    });

    expect(observe).toHaveBeenCalledWith(
      document,
      expect.objectContaining({ childList: true, subtree: true }),
    );
    onMutation?.([], {} as MutationObserver);
    expect(disconnect).not.toHaveBeenCalled();

    document.body.appendChild(space.el);
    onMutation?.([], {} as MutationObserver);

    expect(space.width).toBe(24);
    expect(saved).toEqual([24]);
    expect(disconnect).toHaveBeenCalledTimes(1);
    space.el.remove();
  });
});
