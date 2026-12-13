import { ClockWidgetBase, CLOCK_REGEX } from "../base";
import { SourceRange } from "./shared";
import { InteractiveWidget } from "./widget";

export { CLOCK_REGEX };

export class ClockWidget extends InteractiveWidget<ClockWidgetBase> {
  constructor(opts: {
    originalNode: SourceRange;
    originalText: string;
    locked?: boolean;
  }) {
    super(new ClockWidgetBase(opts), opts);
  }
}
