import { isNil } from 'lodash-es'
import { toast } from 'sonner'

import { ApiError } from '@/lib/fetcher'
import { toastError } from '@/lib/notify'
import { confirmAction } from '@/ui/confirm'

export interface ConfirmDeleteParams {
  label: string
  title: string
  description: string
  confirmLabel?: string
  isDanger?: boolean
  successMessage?: string | null
  onConfirm: () => Promise<void>
  onDeleted?: () => void
}

/**
 * Shared delete confirmation through the global confirm host.
 */
export async function confirmDeleteAction(params: ConfirmDeleteParams): Promise<void> {
  const {
    label,
    title,
    description,
    confirmLabel = 'Delete',
    isDanger = true,
    successMessage = 'Deleted',
    onConfirm,
    onDeleted,
  } = params

  const tone = isDanger ? 'danger' : 'default'

  const isConfirmed = await confirmAction({
    label,
    title,
    message: description,
    confirmLabel,
    cancelLabel: 'Cancel',
    tone,
    keepPanels: true,
    onConfirm: async () => {
      try {
        await onConfirm()
      } catch (error) {
        if (error instanceof ApiError && error.status === 409) {
          toast.error(error.message)

          return false
        }

        toastError(error)

        return false
      }

      if (!isNil(successMessage)) {
        toast.success(successMessage)
      }

      return true
    },
  })

  if (isConfirmed) {
    onDeleted?.()
  }
}
