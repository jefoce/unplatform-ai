import { isNil } from 'lodash-es'

const EDITOR_SCOPE_SELECTOR = '[data-mask-editor], [data-clean-up-editor]'
const DIALOG_SELECTOR = '[role="dialog"], [role="alertdialog"]'
const OVERLAY_SELECTOR = `${DIALOG_SELECTOR}, [data-radix-popper-content-wrapper]`

interface OwnEvent {
  currentTarget: Element
  target: EventTarget
}

/** True when the event started inside this element's DOM, not in a portal rendered from it. */
export function isOwnEvent(event: OwnEvent): boolean {
  return event.target instanceof Node && event.currentTarget.contains(event.target)
}

/**
 * True when the target sits in a portal rendered over the open editor,
 * such as a popover, tooltip or confirm dialog.
 */
export function isEditorPortalTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) {
    return false
  }

  if (target === document.body || target === document.documentElement) {
    return false
  }

  const scope = document.querySelector(EDITOR_SCOPE_SELECTOR)

  if (isNil(scope)) {
    return false
  }

  const dialog = scope.closest(DIALOG_SELECTOR)

  if (isNil(dialog)) {
    return false
  }

  if (dialog.contains(target)) {
    return false
  }

  return !isNil(target.closest(OVERLAY_SELECTOR))
}
