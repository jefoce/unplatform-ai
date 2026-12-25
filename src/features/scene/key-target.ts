import { isNil } from 'lodash-es'

const TEXT_FIELDS = 'input, textarea, [contenteditable=true]'
const OWN_KEYS = '[role=slider], [role=combobox], [role=listbox], [role=menu]'

/** The letter on the key, also when the keyboard is set to another alphabet. */
export function keyName(event: KeyboardEvent): string {
  const key = event.key.toLowerCase()
  const isForeign = key.length === 1 && (key.codePointAt(0) ?? 0) > 127

  if (isForeign && event.code.startsWith('Key')) {
    return event.code.slice(3).toLowerCase()
  }

  return key
}

export function keyTarget(event: KeyboardEvent): HTMLElement {
  if (event.target instanceof HTMLElement) {
    return event.target
  }

  return document.body
}

/** A menu or a question on top of the builder gets its keys first. */
export function isOutsideBuilder(target: HTMLElement): boolean {
  if (target === document.body || target === document.documentElement) {
    return false
  }

  const builder = document.querySelector('[data-scene-builder]')

  return !isNil(builder) && !builder.contains(target) && !target.contains(builder)
}

export function isTextField(target: HTMLElement): boolean {
  return !isNil(target.closest(TEXT_FIELDS))
}

/** Sliders use the arrow keys. Space presses a button reached with the keyboard, not a clicked one. */
export function hasOwnKey(target: HTMLElement, key: string): boolean {
  return !isNil(target.closest(OWN_KEYS)) || (key === ' ' && target.matches('button:focus-visible'))
}
