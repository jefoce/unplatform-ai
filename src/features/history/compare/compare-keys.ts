import { isNil } from 'lodash-es'

export type CompareMode = 'parent' | 'root'

/**
 * True when a key press would land inside a text field.
 */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false
  }

  if (target.isContentEditable) {
    return true
  }

  return !isNil(target.closest('input, textarea, select'))
}
