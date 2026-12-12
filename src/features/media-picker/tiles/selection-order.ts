/**
 * Selection order across every kind, 1-based, for the tile badge.
 */
export function selectionNumbers(ids: readonly string[]): Map<string, number> {
  const numbers = new Map<string, number>()

  for (const [index, id] of ids.entries()) {
    numbers.set(id, index + 1)
  }

  return numbers
}
