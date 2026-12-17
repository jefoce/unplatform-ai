import { isEmpty } from 'lodash-es'
import { toast } from 'sonner'

import { acceptFiles, type KindExtensions } from '@/core/media/media-kinds'
import type { MediaKind } from '@/core/media/media-types'
import type { UploadItem } from '@/core/schemas/upload-item'
import { uploadFiles } from '@/lib/api/uploads'

interface UploadDroppedFilesParams {
  files: File[]
  kinds: readonly MediaKind[]
  extensions?: KindExtensions
}

/**
 * Uploads dropped browser files and hints at unsupported ones.
 */
export async function uploadDroppedFiles(params: UploadDroppedFilesParams): Promise<UploadItem[]> {
  const { files, kinds, extensions } = params
  const { accepted, skipped } = acceptFiles({ files, kinds, extensions })

  if (skipped > 0) {
    const suffix = skipped === 1 ? '' : 's'

    toast(`Skipped ${skipped} unsupported file${suffix}`)
  }

  if (isEmpty(accepted)) {
    return []
  }

  return uploadFiles(accepted)
}
