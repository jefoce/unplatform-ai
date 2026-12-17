/**
 * Stable key for a panel's current options, so an old run error can be dropped.
 */
export function toolOptionsKey(parts: unknown[]): string {
  return parts
    .map((part) => {
      return JSON.stringify(part ?? '')
    })
    .join('|')
}
