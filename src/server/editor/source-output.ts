import 'server-only'

import { isNil } from 'lodash-es'

import type { SourceOutput } from '@/core/editor/api'
import type { RecordKind } from '@/core/feed/grid-item'
import type { EditVersion } from '@/core/schemas/edit-stack'

import { readEditStack } from '../repos/edit-stacks'
import { readVersionGrade } from '../repos/grades'
import { getUpload } from '../repos/uploads'
import { linkedVersionOf } from '../services/linked-version'
import { hasSameSound } from './sound-print'

const UPLOAD_PREFIX = 'uploads/'

type GradeState = Pick<SourceOutput, 'isGraded' | 'graded'>

interface VersionPlace {
  recordKind: RecordKind
  recordId: string
  versionId: string | null
}

/** Without an answer the finished file is the safe one, because it has the right sound. */
async function soundsAlike(version: EditVersion, parent: EditVersion): Promise<boolean> {
  try {
    return await hasSameSound(version.file, parent.file)
  } catch (error) {
    console.warn('[unplatform-ai] sound of a graded version not compared', version.id, error)

    return false
  }
}

/**
 * Settings of a graded version, as long as its parent has the same picture and sound. Sound can
 * be mixed and reset on either of them, before or after the grade.
 */
async function gradeState(place: VersionPlace): Promise<GradeState> {
  const { recordKind, recordId, versionId } = place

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

  if (isNil(version) || isNil(parent)) {
    return { isGraded: true, graded: null }
  }

  if (recordKind === 'video' && !(await soundsAlike(version, parent))) {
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

  const place = { recordKind: upload.kind, recordId, versionId }

  return { ...place, ...(await gradeState(place)) }
}
