import { isNil } from 'lodash-es'

import { isMediaDragPayload } from '@/core/media/drag-payload'
import { acceptsReferenceDrop } from '@/features/shared/drop-reference'
import { resolveMediaDrag } from '@/features/shared/media/resolve-media-drag'
import { isHistoryRecordDrag } from '@/features/shared/pointer-drag-payload'
import { linkGenerationFile } from '@/lib/api/uploads'
import { toastError } from '@/lib/notify'

import { addImageReferences } from './mask-replace'

/**
 * Adds a dropped picker tile or history card as an image reference.
 */
export function dropImageReference(payload: unknown): void {
  const run = async () => {
    try {
      if (!acceptsReferenceDrop(payload)) {
        return
      }

      if (isHistoryRecordDrag(payload)) {
        const upload = await linkGenerationFile({
          generationId: payload.record.id,
          versionId: payload.versionId,
        })

        addImageReferences([upload])

        return
      }

      if (!isMediaDragPayload(payload)) {
        return
      }

      const upload = await resolveMediaDrag(payload)

      if (!isNil(upload)) {
        addImageReferences([upload])
      }
    } catch (error) {
      toastError(error, 'Could not add this reference')
    }
  }

  void run()
}
