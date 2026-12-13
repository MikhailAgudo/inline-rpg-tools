import { DiceWidgetBase, DICE_REGEX } from "../base";
import { SourceRange } from "./shared";
import { InteractiveWidget } from "./widget";

export { DICE_REGEX };

export class DiceWidget extends InteractiveWidget<DiceWidgetBase> {
  constructor(opts: {
    originalNode: SourceRange;
    originalText: string;
    locked?: boolean;
  }) {
    super(new DiceWidgetBase(opts), opts);
  }
}
