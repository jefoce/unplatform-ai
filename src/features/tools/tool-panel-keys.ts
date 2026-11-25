import { isNil } from 'lodash-es'
import type { KeyboardEvent } from 'react'

const INTERACTIVE_SELECTOR = 'button, [role=radio], [role=slider], input, textarea, select, a[href]'

interface ToolPanelKeyParams {
  event: KeyboardEvent<HTMLElement>
  onClose: () => void
  onPrimary: () => void
}

/**
 * Escape closes the panel, Enter runs the primary action only outside a control.
 */
export function handleToolPanelKey(params: ToolPanelKeyParams): void {
  const { event, onClose, onPrimary } = params

  if (event.key === 'Escape') {
    event.preventDefault()
    onClose()

    return
  }

  if (event.key !== 'Enter' || event.defaultPrevented) {
    return
  }

  if (event.target instanceof HTMLElement && !isNil(event.target.closest(INTERACTIVE_SELECTOR))) {
    return
  }

  event.preventDefault()
  onPrimary()
}
