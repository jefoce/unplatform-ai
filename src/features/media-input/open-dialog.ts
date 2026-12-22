import { isNil } from 'lodash-es'

const DIALOG_SELECTOR = '[role="dialog"], [role="alertdialog"]'
const CLOSED_ATTRIBUTES = ['hidden', 'inert'] as const

function hasClosedAttribute(node: Element): boolean {
  if (node.getAttribute('aria-hidden') === 'true' || node.getAttribute('data-state') === 'closed') {
    return true
  }

  return CLOSED_ATTRIBUTES.some((name) => {
    return node.hasAttribute(name)
  })
}

function hasHiddenStyle(node: Element): boolean {
  const style = window.getComputedStyle(node)

  if (style.display === 'none') {
    return true
  }

  if (style.visibility === 'hidden' || style.visibility === 'collapse') {
    return true
  }

  return style.opacity === '0'
}

/**
 * True when the dialog is open and rendered, not hidden by itself or an ancestor.
 */
function isDialogVisible(element: Element): boolean {
  const hasLayout = document.documentElement.getClientRects().length > 0

  if (hasLayout && element.getClientRects().length === 0) {
    return false
  }

  let node: Element | null = element

  while (!isNil(node)) {
    if (hasClosedAttribute(node) || hasHiddenStyle(node)) {
      return false
    }

    node = node.parentElement
  }

  return true
}

/**
 * A modal owns paste and drop, so nothing leaks to the generator behind it.
 */
export function hasOpenDialog(): boolean {
  if (typeof window === 'undefined') {
    return false
  }

  return Array.from(document.querySelectorAll(DIALOG_SELECTOR)).some(isDialogVisible)
}
