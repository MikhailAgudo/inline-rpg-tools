import { TFile, Vault } from "obsidian";

type Match = { line: number; index: number; text: string };

/**
 * Replace one inline element in a note.
 *
 * With known lines, the element is the `replaceIndex`-th regex match in that
 * line range. When `expectedText` is given, the match must also still read
 * exactly as the widget last saw it; if it doesn't (the rendered elements and
 * the source drifted apart), the match with that exact text is used instead,
 * or nothing is changed when it can't be found.
 *
 * Without known lines (`-1`), the whole file is searched and the element is
 * only replaced when `expectedText` occurs exactly once, so an unrelated
 * element is never changed.
 *
 * Resolves to whether the note was changed.
 */
export const replaceInFile = (opts: {
  vault: Vault;
  file: TFile;
  lineStart: number;
  lineEnd: number;
  regex: RegExp;
  newValue: string;
  replaceIndex: number;
  expectedText?: string;
}): Promise<boolean> => {
  const { expectedText } = opts;
  const linesKnown = opts.lineStart >= 0 && opts.lineEnd >= 0;
  if (!linesKnown && expectedText === undefined) return Promise.resolve(false);

  const flags = opts.regex.flags.includes("g")
    ? opts.regex.flags
    : `${opts.regex.flags}g`;
  let replaced = false;

  const update = (content: string): string => {
    const lines = content.split("\n");
    const regex = new RegExp(opts.regex.source, flags);
    const first = linesKnown ? opts.lineStart : 0;
    const last = Math.min(
      linesKnown ? opts.lineEnd : lines.length - 1,
      lines.length - 1,
    );

    const matches: Match[] = [];
    for (let line = first; line <= last; line++) {
      regex.lastIndex = 0;
      for (
        let match = regex.exec(lines[line]);
        match !== null;
        match = regex.exec(lines[line])
      ) {
        matches.push({ line, index: match.index, text: match[0] });
        if (match[0] === "") regex.lastIndex++;
      }
    }

    let target: Match | undefined;
    const byIndex = linesKnown ? matches[opts.replaceIndex] : undefined;
    if (byIndex && (expectedText === undefined || byIndex.text === expectedText)) {
      target = byIndex;
    } else if (expectedText !== undefined) {
      const sameText = matches
        .map((match, position) => ({ match, position }))
        .filter(({ match }) => match.text === expectedText);
      if (linesKnown && sameText.length > 0) {
        // Prefer the identical element closest to where it was expected
        sameText.sort(
          (left, right) =>
            Math.abs(left.position - opts.replaceIndex) -
            Math.abs(right.position - opts.replaceIndex),
        );
        target = sameText[0].match;
      } else if (sameText.length === 1) {
        target = sameText[0].match;
      }
    }

    if (!target) return content;

    const text = lines[target.line];
    lines[target.line] =
      text.substring(0, target.index) +
      opts.newValue +
      text.substring(target.index + target.text.length);
    replaced = true;
    return lines.join("\n");
  };

  const fail = (error: unknown) => {
    console.error("Inline RPG Tools: could not update the note", error);
    return false;
  };
  try {
    return Promise.resolve(opts.vault.process(opts.file, update)).then(
      () => replaced,
      fail,
    );
  } catch (error) {
    return Promise.resolve(fail(error));
  }
};
