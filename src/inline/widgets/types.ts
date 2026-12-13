/**
 * Types shared by every widget.
 */

/**
 * The event behind a change the user made. Clicks give a `MouseEvent`, but
 * menu items can also be chosen with the keyboard, which gives a
 * `KeyboardEvent` with no mouse position.
 */
export type ClickOrKeyEvent = MouseEvent | KeyboardEvent;

/** What a view hands to a widget's `generateDOM` */
export type DomOptions = {
  /**
   * Put the cursor into the element's markdown so it can be edited by hand.
   * Only Live Preview has a cursor; in Reading view this is left out, and
   * widgets then leave out their "Edit" menu item.
   */
  onFocus?: () => void;

  /** Save the widget's new state. Called after every change the user makes. */
  onChange?: (event?: ClickOrKeyEvent) => void;

  /** Document to create elements in, so widgets work in popout windows */
  doc?: Document;
};

/** What every interactive widget's constructor receives */
export type WidgetOptions = {
  /** The element's markdown, with or without backticks: "`3/10`" */
  markdown: string;

  /**
   * Lock the widget because of the "Lock all inline elements" setting.
   * Unlike a `!` in the markdown, this is never written to the note.
   */
  lockedBySettings?: boolean;
};
