'use client'

import type { CardAction } from './card-action'
import { confirmDeleteAction } from './confirm-delete'

interface CardActionsState {
  handleSelect: (action: CardAction) => void
}

/**
 * Confirm state shared by the card stack and the details footer.
 */
export function useCardActions(onDeleted?: () => void): CardActionsState {
  const handleSelect = (action: CardAction) => {
    if ('confirm' in action) {
      const { label, title, description, confirmLabel, isDanger, successMessage, onConfirm } =
        action.confirm

      void confirmDeleteAction({
        label,
        title,
        description,
        confirmLabel,
        isDanger,
        successMessage,
        onConfirm,
        onDeleted,
      })

      return
    }

    action.onSelect()
  }

  return { handleSelect }
}
