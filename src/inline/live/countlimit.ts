import { CountLimitWidgetBase, COUNT_LIMIT_REGEX } from "../base";
import { SourceRange } from "./shared";
import { InteractiveWidget } from "./widget";

export { COUNT_LIMIT_REGEX };

export class CountLimitWidget extends InteractiveWidget<CountLimitWidgetBase> {
  constructor(opts: {
    originalNode: SourceRange;
    originalText: string;
    locked?: boolean;
  }) {
    super(new CountLimitWidgetBase(opts), opts);
  }
}
