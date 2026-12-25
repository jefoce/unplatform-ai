import 'server-only'

import { isNil } from 'lodash-es'

import { type Grade, GradeSchema } from '@/core/grade/grade'

import { gradeFilePath } from '../fs/edit-files'
import { readJson, removeOwnedFile, writeJsonAtomic } from '../fs/json-file'

export async function readVersionGrade(versionId: string): Promise<Grade | null> {
  return readJson(gradeFilePath(versionId), GradeSchema)
}

/**
 * Keeps the settings of a graded version. Other tools carry no grade and save nothing.
 */
export async function saveVersionGrade(versionId: string, grade: Grade | undefined): Promise<void> {
  if (isNil(grade)) {
    return
  }

  await writeJsonAtomic({ file: gradeFilePath(versionId), data: grade })
}

/**
 * Drops the settings of a version that never made it into its stack.
 */
export async function removeVersionGrade(versionId: string): Promise<void> {
  await removeOwnedFile(gradeFilePath(versionId))
}
