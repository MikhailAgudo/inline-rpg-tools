import { TrackWidgetBase, TRACK_REGEX } from "../base";
import { SourceRange } from "./shared";
import { InteractiveWidget } from "./widget";

export { TRACK_REGEX };

export class TrackWidget extends InteractiveWidget<TrackWidgetBase> {
  highlight: boolean;

  constructor(opts: {
    originalNode: SourceRange;
    originalText: string;
    highlight: boolean;
    locked?: boolean;
  }) {
    super(new TrackWidgetBase(opts), opts);
    this.highlight = opts.highlight;
  }

  protected sameOptions(other: this): boolean {
    return this.highlight === other.highlight;
  }
}
