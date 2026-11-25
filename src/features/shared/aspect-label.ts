/**
 * Display label for an aspect choice. `auto` reads as a word.
 */
export function aspectLabel(value: string): string {
  if (value === 'auto') {
    return 'Auto'
  }

  return value
}
