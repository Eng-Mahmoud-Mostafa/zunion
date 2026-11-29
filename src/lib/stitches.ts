/** Only accept an explicit Stitches label followed by one positive total.
 * Never infer the total from colour rows, dimensions or other report numbers. */
export function parseStitches(text: string): number | null {
  const values: number[] = [];
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/\bstitches\s*:?\s*([0-9]+(?:[, .][0-9]{3})*)(?![0-9.,])/i);
    if (!match) continue;
    const count = Number(match[1].replace(/[, .]/g, ""));
    if (Number.isSafeInteger(count) && count > 0 && count <= 10000000) values.push(count);
  }
  const unique = [...new Set(values)];
  return unique.length === 1 ? unique[0] : null;
}
