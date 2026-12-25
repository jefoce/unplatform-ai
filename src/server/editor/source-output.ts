import 'server-only'

import { isNil } from 'lodash-es'

import type { SourceOutput } from '@/core/editor/api'

import { getUpload } from '../repos/uploads'
import { linkedVersionOf } from '../services/linked-version'

const UPLOAD_PREFIX = 'uploads/'

/** History item and version behind an upload, or null. */
export async function sourceOutput(ref: string): Promise<SourceOutput | null> {
  if (!ref.startsWith(UPLOAD_PREFIX)) {
    return null
  }

  const upload = await getUpload(ref.slice(UPLOAD_PREFIX.length))
  const recordId = upload?.sourceRecordId

  if (isNil(upload) || isNil(recordId) || (upload.kind !== 'video' && upload.kind !== 'image')) {
    return null
  }

  const versionId = upload.refVersionId ?? (await linkedVersionOf({ recordId, upload }))

  return { recordKind: upload.kind, recordId, versionId }
}
