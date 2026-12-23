'use client'

import { useCallback } from 'react'
import { toast } from 'sonner'

import type { UploadItem } from '@/core/schemas/upload-item'
import { deleteUpload } from '@/lib/api/uploads'
import { toastError } from '@/lib/notify'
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

  const handleDeleteRequest = useCallback(
    (item: UploadItem) => {
      void confirmAction({
        label: 'Delete upload?',
        title: 'Delete upload?',
        message: 'Removes the app copy. Linked files keep the original on disk.',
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

  return { handleDeleteRequest }
}
