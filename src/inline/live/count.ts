import { CountWidgetBase, COUNT_REGEX } from "../base";
import { SourceRange } from "./shared";
import { InteractiveWidget } from "./widget";

export { COUNT_REGEX };

export class CountWidget extends InteractiveWidget<CountWidgetBase> {
  constructor(opts: {
    originalNode: SourceRange;
    originalText: string;
    locked?: boolean;
  }) {
    super(new CountWidgetBase(opts), opts);
  }
}
