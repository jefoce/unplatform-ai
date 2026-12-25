import 'server-only'

import { isNil } from 'lodash-es'

import type { ToolRecord } from '@/core/schemas/tool-record'

import { isVersionCommitted } from '../edits/committed-version'
import { removeVersionGrade } from '../repos/grades'

interface UnusedGradeParams {
  record: ToolRecord
  recordId: string
  versionId: string
}

/**
 * Removes the settings of a graded version whose append failed.
 */
export async function dropUnusedGrade(params: UnusedGradeParams): Promise<void> {
  const { record, recordId, versionId } = params

  if (isNil(record.grade) || (await isVersionCommitted(recordId, versionId))) {
    return
  }

  await removeVersionGrade(versionId)
}
