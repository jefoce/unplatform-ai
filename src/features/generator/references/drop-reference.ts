'use client'

import { isNil } from 'lodash-es'

import { isMediaDragPayload } from '@/core/media/drag-payload'
import { resolveMediaDrag } from '@/features/shared/media/resolve-media-drag'
import { isHistoryRecordDrag } from '@/features/shared/pointer-drag-payload'
import { toastError } from '@/lib/notify'

import { linkRecordReference } from '../record-input'
import { useGeneratorStore } from '../store/store'

/**
 * Accepts a history record or a picker tile.
 */
export function acceptsReferenceDrop(payload: unknown): boolean {
  return isHistoryRecordDrag(payload) || isMediaDragPayload(payload)
}

/**
 * Adds a dropped history record or picker tile as a reference.
 */
export function dropReference(payload: unknown): void {
  const run = async () => {
    try {
      if (isHistoryRecordDrag(payload)) {
        await linkRecordReference(payload.record, payload.versionId)

        return
      }

      if (!isMediaDragPayload(payload)) {
        return
      }

      const upload = await resolveMediaDrag(payload)

      if (!isNil(upload)) {
        useGeneratorStore.getState().addReferences([upload])
      }
    } catch (error) {
      toastError(error, 'Could not add this reference')
    }
  }

  void run()
}
