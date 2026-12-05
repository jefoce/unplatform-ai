import { isNil } from 'lodash-es'

const EDITABLE_TARGETS = 'input, textarea, [contenteditable="true"]'

/**
 * True when the context menu belongs to a text field.
 * Everywhere else the app replaces the web menu.
 */
function shouldKeepContextMenu(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) {
    return false
  }

  return !isNil(target.closest(EDITABLE_TARGETS))
}

/**
 * Suppresses the web context menu outside text fields.
 */
export function installContextMenuGuard(doc: Document): void {
  doc.addEventListener('contextmenu', (event) => {
    if (shouldKeepContextMenu(event.target)) {
      return
    }

    event.preventDefault()
  })
}
