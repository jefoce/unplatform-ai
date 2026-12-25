'use client'

import { useMemo } from 'react'
import { isNil } from 'lodash-es'

import type { UploadItem } from '@/core/schemas/upload-item'
import { PickerBody } from '@/features/media-picker/picker/PickerBody'
import type { PickerOutputCandidate, PickerRequest } from '@/features/media-picker/picker/store'
import { toastError } from '@/lib/notify'

import { useMissing } from '../missing-store'
import { addUpload, openProjectId } from '../new-items'
import { outputUpload } from '../output-upload'
import { relinkTo } from '../relink'
import { RelinkBanner } from './RelinkBanner'

function addPicked(load: () => Promise<UploadItem>): void {
  const run = async (): Promise<void> => {
    const projectId = openProjectId()
    const upload = await load()
    const { relinking } = useMissing.getState()

    if (isNil(relinking)) {
      await addUpload(upload, { projectId })
    } else {
      await relinkTo(upload, relinking)
    }
  }

  run().catch((error: unknown) => {
    toastError(error, 'Could not add this file')
  })
}

function pickUpload(item: UploadItem): void {
  addPicked(() => {
    return Promise.resolve(item)
  })
}

function pickOutput(item: PickerOutputCandidate): void {
  addPicked(() => {
    const { recordKind, recordId, outputId, versionId } = item

    return outputUpload({
      recordKind,
      recordId,
      outputId: outputId ?? null,
      versionId: versionId ?? null,
    })
  })
}

/**
 * Uploads, History and folders, the same picker as everywhere. A click adds, a drag places.
 * While a missing file is being relinked, a click replaces it.
 */
export function MediaPanel() {
  const request = useMemo((): PickerRequest => {
    return {
      id: 0,
      openerKey: 'editor:media',
      kinds: ['video', 'image', 'audio'],
      anchor: null,
      mode: { kind: 'pick', onPick: pickUpload },
      output: { onPick: pickOutput, onToggle: pickOutput },
    }
  }, [])

  return (
    <>
      <RelinkBanner />
      <PickerBody variant="embedded" request={request} />
    </>
  )
}
