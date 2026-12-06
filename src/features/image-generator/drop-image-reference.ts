import { isNil } from 'lodash-es'

import { isMediaDragPayload } from '@/core/media/drag-payload'
import { resolveMediaDrag } from '@/features/shared/media/resolve-media-drag'
import { toastError } from '@/lib/notify'

import { addImageReferences } from './mask-replace'

/**
 * Adds a dropped picker tile or history card as an image reference.
 */
export function dropImageReference(payload: unknown): void {
  if (!isMediaDragPayload(payload)) {
    return
  }

  const run = async () => {
    try {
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
