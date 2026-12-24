import { toast } from 'sonner'

import type { UploadItem } from '@/core/schemas/upload-item'
import { attachedText } from '@/features/shared/reference-outcome'

import { useGeneratorStore } from '../store/store'

/**
 * Puts another upload into a slot. Refuses one that already has its own slot.
 */
export function replaceVideoReference(id: string, upload: UploadItem): boolean {
  const { references, uploadsById, replaceReference } = useGeneratorStore.getState()

  if (upload.id !== id && references.includes(upload.id)) {
    toast.error(attachedText({ id: upload.id, references, uploadsById }))

    return false
  }

  replaceReference(id, upload)

  return true
}
