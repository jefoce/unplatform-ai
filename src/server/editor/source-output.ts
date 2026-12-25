import 'server-only'

import { isNil } from 'lodash-es'

import type { GradedVersion, SourceOutput } from '@/core/editor/api'

import { readEditStack } from '../repos/edit-stacks'
import { readVersionGrade } from '../repos/grades'
import { getUpload } from '../repos/uploads'
import { linkedVersionOf } from '../services/linked-version'

const UPLOAD_PREFIX = 'uploads/'

/** Settings of a graded version, as long as the picture before the grade is there. */
async function gradedVersion(
  recordId: string,
  versionId: string | null,
): Promise<GradedVersion | null> {
  if (isNil(versionId)) {
    return null
  }

  const grade = await readVersionGrade(versionId)

  if (isNil(grade)) {
    return null
  }

  const versions = (await readEditStack(recordId))?.versions ?? []

  const parentId = versions.find((version) => {
    return version.id === versionId
  })?.parentId

  const hasParent = versions.some((version) => {
    return version.id === parentId && version.status === 'completed'
  })

  if (isNil(parentId) || !hasParent) {
    return null
  }

  return { parentId, grade }
}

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

  return {
    recordKind: upload.kind,
    recordId,
    versionId,
    graded: await gradedVersion(recordId, versionId),
  }
}
