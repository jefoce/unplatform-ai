/**
 * Count and noun, pluralized with a plain `s`.
 * A single item stays singular, so the UI never says "1 images".
 */
export function plural(count: number, noun: string): string {
  const word = count === 1 ? noun : `${noun}s`

  return `${String(count)} ${word}`
}

/**
 * Joins items as "a, b, and c" or "a, b, or c", matching the old local helpers.
 */
export function joinWords(items: readonly string[], conjunction: 'and' | 'or'): string {
  const [first] = items

  if (items.length < 2) {
    return first ?? ''
  }

  if (items.length === 2) {
    return `${items[0]} ${conjunction} ${items[1]}`
  }

  return `${items.slice(0, -1).join(', ')}, ${conjunction} ${items.at(-1)}`
}
