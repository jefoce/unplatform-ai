import 'server-only'

import { isNil } from 'lodash-es'

import type { SourceOutput } from '@/core/editor/api'

import { readEditStack } from '../repos/edit-stacks'
import { readVersionGrade } from '../repos/grades'
import { getUpload } from '../repos/uploads'
import { linkedVersionOf } from '../services/linked-version'

const UPLOAD_PREFIX = 'uploads/'

type GradeState = Pick<SourceOutput, 'isGraded' | 'graded'>

/**
 * Settings of a graded version, as long as its parent has the same picture and sound. Sound can
 * be mixed after the grade, on either of them, and nothing tells when that was.
 */
async function gradeState(recordId: string, versionId: string | null): Promise<GradeState> {
  if (isNil(versionId)) {
    return { isGraded: false, graded: null }
  }

  const grade = await readVersionGrade(versionId)

  if (isNil(grade)) {
    return { isGraded: false, graded: null }
  }

  const versions = (await readEditStack(recordId))?.versions ?? []

  const version = versions.find((entry) => {
    return entry.id === versionId
  })

  const parent = versions.find((entry) => {
    return entry.id === version?.parentId && entry.status === 'completed'
  })

  if (isNil(parent) || !isNil(version?.sound) || !isNil(parent.sound)) {
    return { isGraded: true, graded: null }
  }

  return { isGraded: true, graded: { parentId: parent.id, grade } }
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
    ...(await gradeState(recordId, versionId)),
  }
}
