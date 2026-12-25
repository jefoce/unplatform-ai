'use client'

import { useCallback } from 'react'
import { toast } from 'sonner'

import type { UploadItem } from '@/core/schemas/upload-item'
import { deleteUpload } from '@/lib/api/uploads'
import { toastError } from '@/lib/notify'
import { withTimelineNote } from '@/lib/timeline-note'
import { confirmAction } from '@/ui/confirm'

interface UseDeleteUploadParams {
  mutate: () => Promise<unknown>
  onDeleted?: (id: string) => void
}

export interface DeleteUpload {
  handleDeleteRequest: (item: UploadItem) => void
}

export function useDeleteUpload(params: UseDeleteUploadParams): DeleteUpload {
  const { mutate, onDeleted } = params

  const askDelete = useCallback(
    async (item: UploadItem) => {
      const message = await withTimelineNote(
        'Removes the app copy. Linked files keep the original on disk.',
        { recordIds: [], uploadIds: [item.id] },
      )

      await confirmAction({
        label: 'Delete upload?',
        title: 'Delete upload?',
        message,
        confirmLabel: 'Delete',
        cancelLabel: 'Cancel',
        tone: 'danger',
        isCompact: true,
        keepPanels: true,
        onConfirm: async () => {
          try {
            await deleteUpload(item.id)
            await mutate()
            onDeleted?.(item.id)
            toast.success('Upload deleted')

            return true
          } catch (error) {
            toastError(error)

            return false
          }
        },
      })
    },
    [mutate, onDeleted],
  )

  const handleDeleteRequest = useCallback(
    (item: UploadItem) => {
      void askDelete(item)
    },
    [askDelete],
  )

  return { handleDeleteRequest }
}
