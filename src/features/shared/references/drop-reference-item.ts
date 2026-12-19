'use client'

import { isNil } from 'lodash-es'

import { isMediaDragPayload } from '@/core/media/drag-payload'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import type { UploadItem } from '@/core/schemas/upload-item'
import { toastError } from '@/lib/notify'

import { acceptsReferenceDrop } from '../drop-reference'
import { resolveMediaDrag } from '../media/resolve-media-drag'
import { isHistoryRecordDrag } from '../pointer-drag-payload'

interface DropReferenceItemParams {
  payload: unknown
  linkRecord: (record: GenerationRecord, versionId?: string) => Promise<void>
  add: (uploads: UploadItem[]) => void
}

/**
 * Applies a dropped history record or picker tile as a reference.
 */
export function dropReferenceItem(params: DropReferenceItemParams): void {
  const { payload, linkRecord, add } = params

  const run = async () => {
    try {
      if (!acceptsReferenceDrop(payload)) {
        return
      }

      if (isHistoryRecordDrag(payload)) {
        await linkRecord(payload.record, payload.versionId)

        return
      }

      if (!isMediaDragPayload(payload)) {
        return
      }

      const upload = await resolveMediaDrag(payload)

      if (!isNil(upload)) {
        add([upload])
      }
    } catch (error) {
      toastError(error, 'Could not add this reference')
    }
  }

  void run()
}
