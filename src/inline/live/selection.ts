/**
 * Which inline elements a cursor or selection change affects.
 *
 * Live Preview shows an element's markdown instead of its widget while the
 * cursor or selection touches it, so it can be edited. When the cursor
 * moves, these helpers find the few elements whose look can change, instead
 * of checking every element on screen.
 */

import { EditorSelection } from "@codemirror/state";

export type PositionRange = { from: number; to: number };

/** Whether the selection touches a range (being right next to it counts) */
export const isRangeSelected = (
  range: PositionRange,
  selection: EditorSelection,
): boolean =>
  selection.ranges.some(
    (selected) => selected.from <= range.to && selected.to >= range.from,
  );

/**
 * The parts of the document where widgets can appear or disappear because
 * the selection changed from `previous` to `next`. Returns null when every
 * element has to be checked (with several selections at once, which is
 * rare).
 */
export const rangesAffectedBySelectionChange = (
  previous: EditorSelection,
  next: EditorSelection,
): PositionRange[] | null => {
  if (previous.ranges.length !== 1 || next.ranges.length !== 1) {
    return null;
  }

  const before = previous.ranges[0];
  const after = next.ranges[0];

  // The cursor moved: only the old and the new cursor position matter
  if (before.empty && after.empty) {
    return [
      { from: before.head, to: before.head },
      { from: after.head, to: after.head },
    ];
  }

  const selectionsOverlap = before.from <= after.to && after.from <= before.to;

  // The selection jumped somewhere else: both the old and the new one matter
  if (!selectionsOverlap) {
    return [
      { from: before.from, to: before.to },
      { from: after.from, to: after.to },
    ];
  }

  // The selection grew or shrank: only the stretch between each old end and
  // its new position matters
  const affected: PositionRange[] = [];

  if (before.from !== after.from) {
    affected.push({
      from: Math.min(before.from, after.from),
      to: Math.max(before.from, after.from),
    });
  }

  if (before.to !== after.to) {
    affected.push({
      from: Math.min(before.to, after.to),
      to: Math.max(before.to, after.to),
    });
  }

  return affected;
};

/**
 * The elements that overlap any of the ranges. `elements` must be sorted by
 * position and must not overlap each other, which is true for inline code.
 */
export const elementsInRanges = <
  Element extends { spanFrom: number; spanTo: number },
>(
  elements: Element[],
  ranges: PositionRange[],
): Element[] => {
  const found = new Set<Element>();

  for (const range of ranges) {
    // Binary search for the first element that doesn't end before the range
    let low = 0;
    let high = elements.length;

    while (low < high) {
      const middle = Math.floor((low + high) / 2);

      if (elements[middle].spanTo < range.from) {
        low = middle + 1;
      } else {
        high = middle;
      }
    }

    // From there, take elements until one starts after the range
    for (
      let index = low;
      index < elements.length && elements[index].spanFrom <= range.to;
      index++
    ) {
      found.add(elements[index]);
    }
  }

  return Array.from(found);
};
