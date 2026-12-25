import 'server-only'

import { isNil } from 'lodash-es'

import type { UploadsById } from '@/core/api/uploads'
import { isNonEmptyString } from '@/core/guards'
import type { AttachedTo } from '@/core/schemas/attached-to'
import type { GenerationInput } from '@/core/schemas/generation-record'
import { editClipOf } from '@/core/video-edit/edit-input'

import { getGeneration } from '../repos/generations'
import { linkedVersionOf } from './linked-version'

/**
 * Video whose versions take the result of an edit.
 * Undefined for an uploaded clip, whose result is an item of its own.
 */
export async function editTargetOf(
  input: GenerationInput,
  uploads: UploadsById,
): Promise<AttachedTo | undefined> {
  const upload = editClipOf(input, uploads)
  const recordId = upload?.sourceRecordId

  if (isNil(upload) || !isNonEmptyString(recordId)) {
    return undefined
  }

  const source = await getGeneration(recordId)

  if (isNil(source?.output)) {
    return undefined
  }

  // A video without versions yet is named by its own id, and its original becomes the parent.
  const versionId = upload.refVersionId ?? (await linkedVersionOf({ recordId, upload }))

  return { recordId, versionId: versionId ?? recordId }
}
