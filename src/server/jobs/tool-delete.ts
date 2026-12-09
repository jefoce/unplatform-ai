import 'server-only'

import { isRecordSource } from '@/core/schemas/tool-record'

import { removeTempDir } from '../fs/temp-dir'
import { deleteTool, listTools } from '../repos/tools'
import { runScratchDirPath, runTempDirPath } from './tool-run-outputs'

/**
 * Drops tool records that only point at the deleted record,
 * with their per-run scratch dirs and the shared run temp dir.
 */
export async function deleteToolsForRecord(recordId: string): Promise<void> {
  const records = await listTools()

  const owned = records.filter((record) => {
    if (record.savedAs === recordId) {
      return true
    }

    return isRecordSource(record.source) && record.source.recordId === recordId
  })

  for (const record of owned) {
    await deleteTool(record.id)
    await removeTempDir(runScratchDirPath(record.id))
  }

  await removeTempDir(runTempDirPath(recordId))
}
