/** The numbers inside a citation marker's brackets: "1", "^1", "1, 2" or "1; 2". */
export function citedNumbers(marker: string): number[] {
  return marker.split(/[,;]/).map((value) => Number(value.replace(/[\s^]/g, "")));
}
