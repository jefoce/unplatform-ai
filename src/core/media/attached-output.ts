import { isNil } from 'lodash-es'

import type { UploadsById } from '../api/uploads'

export interface OutputIdentity {
  recordId: string

  /** Null for a video record, which has one output. */
  outputId: string | null

  /** The version that is shown. Null when the record has no edits. */
  versionId: string | null
}

interface AttachedOutputParams {
  output: OutputIdentity
  attachedIds: readonly string[]
  uploadsById: UploadsById
}

/**
 * Attached upload that was linked from exactly this output and version, null when none.
 * Reads only live draft data, so the answer does not depend on where the upload was added.
 */
export function attachedOutputId(params: AttachedOutputParams): string | null {
  const { output, attachedIds, uploadsById } = params

  const found = attachedIds.find((id) => {
    const upload = uploadsById[id]

    if (isNil(upload) || upload.sourceRecordId !== output.recordId) {
      return false
    }

    if ((upload.refVersionId ?? null) !== output.versionId) {
      return false
    }

    return (upload.sourceOutputId ?? null) === output.outputId
  })

  return found ?? null
}
