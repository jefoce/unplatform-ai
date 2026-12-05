import { isNil } from 'lodash-es'

import { isMediaDragPayload } from '@/core/media/drag-payload'
import { resolveMediaDrag } from '@/features/shared/media/resolve-media-drag'
import { toastError } from '@/lib/notify'

import { useImageGeneratorStore } from './store'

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
        useImageGeneratorStore.getState().addReferences([upload])
      }
    } catch (error) {
      toastError(error, 'Could not add this reference')
    }
  }

  void run()
}
