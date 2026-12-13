/**
 * Small text helpers.
 */

/** Upper-case the first letter: "red" → "Red" */
export const capitalize = (text: string): string =>
  text ? text[0].toUpperCase() + text.substring(1) : "";
