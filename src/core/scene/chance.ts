/** The same step always gives the same number 0..1, so a clip renders the same every time. */
export function chance(step: number): number {
  const value = Math.sin(step * 127.1 + 11.7) * 43758.5453

  return value - Math.floor(value)
}
