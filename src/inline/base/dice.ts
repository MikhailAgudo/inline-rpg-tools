import { setTooltip } from "obsidian";
import {
  capitalize,
  COMPARE_SOURCE,
  DiceFormula,
  formatDiceResult,
  FORMULA_SOURCE,
  identity,
  parseDiceFormula,
  rollDiceFormula,
} from "src/utils";
import { createMenu, KNOWN_COLORS } from "./shared";
import { BaseWidget, createRoot, DomOptions } from "./types";

const PARAMS_SOURCE = "(?:[|,]#?[\\w\\d]+)*";
const RESULT_SOURCE = "(?:(?: = |: )[^`]+)?";
const DICE_SOURCE = `!?(?:sm|lg|s|l)?${FORMULA_SOURCE}(?:${COMPARE_SOURCE})?${PARAMS_SOURCE}${RESULT_SOURCE}`;

export const DICE_REGEX = new RegExp(`^\`${DICE_SOURCE}\`$`);
export const DICE_REGEX_G = new RegExp(`\`${DICE_SOURCE}\``, "g");

const DICE_PARTS_REGEX = new RegExp(
  `^(!)?(sm|lg|s|l)?(${FORMULA_SOURCE}(?:${COMPARE_SOURCE})?)(${PARAMS_SOURCE})(?:( = |: )(.*))?$`,
);
const DETAIL_REGEX = /^((?:-?\d+, )*-?\d+) \((.+)\)$/;

const MIN_SIZE = 10;
const SIZE_DEFAULT = 32;
const SIZE_SMALL = 26;
const SIZE_LARGE = 44;
const MAX_REROLL_ATTEMPTS = 10;
/** Delays (ms) between the frames of the rolling animation */
const ROLL_INTERVALS = [30, 60, 60, 90, 90, 120, 160];

const parseResultValue = (text: string): number | string => {
  const trimmed = text.trim();
  if (/^[+-]?\d+$/.test(trimmed)) return parseInt(trimmed);
  return trimmed;
};

export class DiceWidgetBase implements BaseWidget {
  type: "num" | "fudge" = "num";

  /** Locked through the leading `!` in markdown */
  disabled: boolean;
  /** Locked globally through plugin settings (not saved to markdown) */
  locked: boolean;
  quantity: number;
  min: number = 1;
  max: number;
  add: number;
  /** Displayed result: a number, a string (e.g. Pass / Fail), or "" when not rolled */
  value: number | string;
  /** Numeric total of the latest roll */
  total: number;
  color: string;
  size: number;
  explicit: boolean;
  advantage: "a" | "d" | null;
  rolls: number[] = [];
  /** The formula exactly as written in markdown (including any comparison) */
  formulaText: string;
  formula: DiceFormula;

  el: HTMLElement;
  svgEl: SVGElement;
  valueEl: HTMLElement;

  constructor(opts: { originalText: string; locked?: boolean }) {
    this.locked = !!opts.locked;
    this.parseValue(opts.originalText);

    if (this.size < MIN_SIZE) this.size = MIN_SIZE;
  }

  get isLocked(): boolean {
    return this.disabled || this.locked;
  }

  private parseValue(text: string) {
    this.disabled = false;
    this.color = "";
    this.size = SIZE_DEFAULT;
    this.type = "num";
    this.quantity = 1;
    this.min = 1;
    this.max = 20;
    this.add = 0;
    this.value = "";
    this.total = 0;
    this.explicit = false;
    this.advantage = null;
    this.rolls = [];
    this.formulaText = "d20";

    const normalized = text.replace(/^`+|`+$/g, "");
    const match = normalized.match(DICE_PARTS_REGEX);

    let cSize = "";
    let paramsText = "";
    let valueText: string | undefined;

    if (match) {
      this.disabled = !!match[1];
      cSize = match[2] || "";
      this.formulaText = match[3];
      paramsText = match[4] || "";
      valueText = match[6];
    } else {
      // Lenient fallback: take everything before the result as the formula
      const resultMatch = normalized.match(/^(.*?)(?:( = |: )(.*))?$/);
      let control = resultMatch?.[1] ?? normalized;
      valueText = resultMatch?.[3];
      if (control.startsWith("!")) {
        this.disabled = true;
        control = control.substring(1);
      }
      const paramIndex = control.search(/[|,]/);
      if (paramIndex !== -1) {
        paramsText = control.substring(paramIndex);
        control = control.substring(0, paramIndex);
      }
      this.formulaText = control.trim() || "d20";
    }

    this.formula = parseDiceFormula(this.formulaText) ?? {
      terms: [
        {
          kind: "dice",
          sign: 1,
          quantity: 1,
          fudge: false,
          min: 1,
          max: 20,
          explode: null,
          keep: null,
          success: null,
          advantage: null,
        },
      ],
      comparison: null,
    };

    const firstDice = this.formula.terms.find((term) => term.kind === "dice");
    if (firstDice && firstDice.kind === "dice") {
      this.type = firstDice.fudge ? "fudge" : "num";
      this.quantity = firstDice.quantity;
      this.min = firstDice.min;
      this.max = firstDice.max;
      this.advantage = firstDice.advantage;
    }
    this.add = this.formula.terms.reduce(
      (sum, term) => (term.kind === "const" ? sum + term.sign * term.value : sum),
      0,
    );

    // Legacy size
    if (cSize) {
      if (cSize.startsWith("s")) {
        this.size = SIZE_SMALL;
      } else if (cSize.startsWith("l")) {
        this.size = SIZE_LARGE;
      }
    }

    // Saved result
    const valStr = valueText ? valueText.trim() : "";
    const detailMatch = valStr.match(DETAIL_REGEX);
    if (detailMatch) {
      this.rolls = detailMatch[1].split(", ").map((n) => parseInt(n));
      this.value = parseResultValue(detailMatch[2]);
    } else if (valStr) {
      this.value = parseResultValue(valStr);
    }
    if (typeof this.value === "number") {
      this.total = this.value;
    } else if (this.rolls.length) {
      this.total = this.rolls.reduce((sum, n) => sum + n, 0);
    }

    // Params
    const params = paramsText
      .split(/[|,]/)
      .filter((param) => param.length > 0);
    for (const param of params) {
      if (param.match(/^\d+$/)) {
        this.size = parseInt(param) || this.size;
      } else if (param === "show") {
        this.explicit = true;
      } else {
        this.color = param;
      }
    }
  }

  /**
   * Roll the formula. Animation frames avoid showing the same number twice in
   * a row so the die visibly "tumbles"; the final roll is a single fair roll
   * and may repeat the previous result.
   */
  private roll(final = true) {
    const previous = this.value;
    let result = rollDiceFormula(this.formula);
    for (
      let attempt = 1;
      !final &&
      attempt < MAX_REROLL_ATTEMPTS &&
      typeof previous === "number" &&
      result.value === previous;
      attempt++
    ) {
      result = rollDiceFormula(this.formula);
    }

    this.rolls = result.rolls;
    this.total = result.total;
    this.value = result.value;
    this.updateValue();
  }

  private updateLockClass() {
    if (!this.el) return;
    if (this.isLocked) {
      this.el.classList.add("srt-dice-disabled");
    } else {
      this.el.classList.remove("srt-dice-disabled");
    }
  }

  private toggleDisable() {
    this.disabled = !this.disabled;
    this.updateLockClass();
  }

  private toggleExplicit() {
    this.explicit = !this.explicit;
  }

  private updateValue() {
    let value = this.value.toString();

    if (this.type === "fudge" && typeof this.value === "number") {
      this.valueEl.classList.remove("srt-dice-fudge-single");
      if (this.value === -1) {
        value = "-";
        this.valueEl.classList.add("srt-dice-fudge-single");
      } else if (this.value === 1) {
        value = "+";
        this.valueEl.classList.add("srt-dice-fudge-single");
      } else if (this.value < 0) {
        value = this.value.toString();
      } else if (this.value > 0) {
        value = `+${this.value}`;
      } else {
        value = " ";
      }
    }

    this.valueEl.textContent = value;
    this.valueEl.classList.toggle("srt-dice-blank", this.value === "");

    if (this.rolls.length > 1) {
      setTooltip(this.el, formatDiceResult(this.rolls, this.value), {
        delay: 0,
      });
    } else {
      setTooltip(this.el, this.formulaText, { delay: 0 });
    }
  }

  getText(wrap = ""): string {
    const hasResult = this.value !== "";

    return [
      wrap,
      this.disabled ? "!" : "",
      this.formulaText,
      this.color ? `,${this.color}` : "",
      this.size !== SIZE_DEFAULT ? `,${this.size}` : "",
      this.explicit ? ",show" : "",
      hasResult ? ": " : "",
      hasResult ? formatDiceResult(this.rolls, this.value) : "",
      wrap,
    ]
      .filter(identity)
      .join("");
  }

  private generateSvg() {
    this.svgEl.empty();

    const center = this.size / 2;
    const width = center - 3;

    const angles: number[] = [];
    if (this.type === "num") {
      switch (this.max) {
        case 2:
          // Circle-like 16-sided polygon: d2
          angles.push(
            -90, -67.5, -45, -22.5,
            0, 22.5, 45, 67.5,
            90, 112.5, 135, 157.5,
            180, 202.5, 225, 247.5
          );
          break;
        case 3:
        case 4:
          // Triangle: d3, d4
          angles.push(-90, 30, 150);
          break;
        case 5:
          // Elongated hexagon: d5
          angles.push(0, 30, 150, 180, 210, 330);
          break;
        case 6:
          // Box-like quadrilateral: d6
          angles.push(-45, 45, 135, 225);
          break;
        case 7:
          // Broad, flat-top pentagon: d7
          angles.push(-110, -70, 20, 90, 160);
          break;
        case 8:
          // Diamond: d8
          angles.push(0, 90, 180, 270);
          break;
        case 10:
        case 100:
          // Flattened diamond: d10, d100
          angles.push(0, 90, 180, 270);
          break;
        case 12:
          // Pointed pentagon: d12
          angles.push(-90, -18, 54, 126, 198);
          break;
        case 14:
          // Narrower-looking, irregularly spaced octagon: d14
          angles.push(-90, -60, -30, 30, 90, 150, 210, 240);
          break;
        case 16:
          // Regular octagon with a flat top: d16
          angles.push(
            -67.5, -22.5,
            22.5, 67.5,
            112.5, 157.5,
            202.5, 247.5
          );
          break;
        case 20:
          // Hexagon: d20
          angles.push(-90, -30, 30, 90, 150, 210);
          break;
        case 24:
          // Clipped-corner square-like octagon: d24
          angles.push(31, 59, 121, 149, 211, 239, 301, 329);
          break;
        case 30:
          // Decagon: d30
          angles.push(-90, -54, -18, 18, 54, 90, 126, 162, 198, 234);
          break;
        default:
          // Default should look like d100
          angles.push(
            -90, -65, -17, 7, 58,
            80, 137, 174, 224
          );
          break;
      }
    } else if (this.type === "fudge") {
      angles.push(-45, 45, 135, 225);
    }

    const points = angles.map((deg: number, index: number) => {
      let length = width;
      if (this.max === 10) {
        if (index === 1 || index === 3) {
          length = width - 3;
        }
      }
      if (this.max === 100) {
        if (index === 1 || index === 3) {
          length = width - 2;
        }
      }
      const x = center + Math.cos((deg * Math.PI) / 180) * length;
      const y = center + Math.sin((deg * Math.PI) / 180) * length;
      return `${x.toFixed(4)} ${y.toFixed(4)}`;
    });

    const pathEl = this.svgEl.createSvg("path", {
      attr: {
        d: `M${points.join("L")}Z`,
        "stroke-linejoin": "round",
        "stroke-width": Math.max(3, Math.round(this.size * 0.12)),
        stroke: "currentColor",
        fill: "currentColor",
      },
    });

    if (this.color) {
      let cssValue = this.color.replace(/[|,]/, "");
      if (KNOWN_COLORS.includes(cssValue)) {
        cssValue = `var(--color-${cssValue})`;
      }
      pathEl.style.stroke = cssValue;
      pathEl.style.fill = cssValue;
    }
  }

  generateDOM({ onFocus, onChange, doc }: DomOptions) {
    this.el = createRoot(doc);
    this.el.classList.add("srt-dice", `srt-dice-${this.type}`);
    this.updateLockClass();

    const sizeText = this.formulaText;
    setTooltip(this.el, sizeText, { delay: 0 });

    if (this.explicit) {
      const expEl = this.el.createEl("span");
      expEl.classList.add("srt-dice-size");
      expEl.textContent = `${sizeText} = `;

      expEl.onclick = (event) => {
        event.preventDefault();
        event.stopPropagation();
        onFocus?.();
      };
    }

    const diceEl = this.el.createEl("span");
    diceEl.classList.add("srt-dice-btn-container");
    diceEl.style.width = `${this.size}px`;

    this.svgEl = diceEl.createSvg("svg", {
      cls: "srt-dice-svg",
      attr: {
        width: this.size || 26,
        height: this.size || 26,
      },
    });

    this.generateSvg();

    this.valueEl = diceEl.createEl("button");
    this.valueEl.classList.add("clickable-icon", "srt-dice-btn");
    this.updateValue();

    const showMenu = (event: MouseEvent) => {
      createMenu([
        {
          title: "Roll",
          disabled: this.isLocked || rolling,
          onClick: (event) => startRoll(event),
        },
        "-",
        {
          title: "Color",
          subMenu: [
            {
              title: "Default",
              checked: this.color === "",
              onClick: (event) => {
                this.color = "";
                onChange?.(event);
              },
            },
            ...KNOWN_COLORS.map((color) => ({
              title: capitalize(color),
              checked: this.color === color,
              onClick: (event: MouseEvent) => {
                this.color = color;
                onChange?.(event);
              },
            })),
          ],
        },
        {
          title: "Size",
          subMenu: [
            {
              title: "Default",
              checked: this.size === SIZE_DEFAULT,
              onClick: (event) => {
                this.size = SIZE_DEFAULT;
                onChange?.(event);
              },
            },
            {
              title: "Small",
              checked: this.size === SIZE_SMALL,
              onClick: (event) => {
                this.size = SIZE_SMALL;
                onChange?.(event);
              },
            },
            {
              title: "Large",
              checked: this.size === SIZE_LARGE,
              onClick: (event) => {
                this.size = SIZE_LARGE;
                onChange?.(event);
              },
            },
            "-",
            {
              title: "Increase",
              onClick: (event) => {
                this.size += 8;
                onChange?.(event);
              },
            },
            {
              title: "Decrease",
              onClick: (event) => {
                const size = Math.max(MIN_SIZE, this.size - 8);
                if (size === this.size) return;
                this.size = size;
                onChange?.(event);
              },
            },
          ],
        },
        {
          title: "Show dice",
          checked: this.explicit,
          onClick: (event) => {
            this.toggleExplicit();
            onChange?.(event);
          },
        },
        {
          title: "Lock",
          checked: this.disabled,
          onClick: (event) => {
            this.toggleDisable();
            onChange?.(event);
          },
        },
        onFocus ? "-" : undefined,
        onFocus
          ? {
            title: "Edit",
            onClick: () => {
              onFocus();
            },
          }
          : undefined,
      ]).showAtMouseEvent(event);
    };

    // Each widget animates on its own; a roll in progress ignores new clicks
    // until the final result has been written.
    let rolling = false;
    const reroll = (event: MouseEvent, frame: number) => {
      const next = frame + 1;
      const isFinal = ROLL_INTERVALS[next] === undefined;
      this.roll(isFinal);

      if (!isFinal) {
        setTimeout(() => reroll(event, next), ROLL_INTERVALS[next] * 0.5);
      } else {
        rolling = false;
        onChange?.(event);
      }
    };
    const startRoll = (event: MouseEvent) => {
      if (this.isLocked || rolling) return;
      rolling = true;
      setTimeout(() => reroll(event, 0), ROLL_INTERVALS[0]);
    };
    this.valueEl.onclick = (event) => {
      event.preventDefault();
      event.stopPropagation();
      startRoll(event);
    };

    this.el.oncontextmenu = (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (rolling) return;
      showMenu(event);
    };
  }
}
