import { isNil } from 'lodash-es'

/**
 * Short value shown for the Blur and Focus settings together.
 */
export function blurValueLabel(strength: number, focus: number | null | undefined): string {
  if (isNil(focus)) {
    return `${String(strength)} · Focus Auto`
  }

  return `${String(strength)} · Focus ${String(focus)}`
}
