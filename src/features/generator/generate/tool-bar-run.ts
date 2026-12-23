'use client'

import { isNil, noop } from 'lodash-es'

import type { ToolRecord } from '@/core/schemas/tool-record'
import { toolBarRunBody, type ToolBarRunParams } from '@/features/shared/tool-bar-body'
import { runEntries, runMeta, startToolRun } from '@/features/tools/tool-run'
import { activeRunRecordOf } from '@/features/tools/tool-run-guard'
import { metaOf } from '@/features/tools/tool-run-meta'
import { trackToolRun } from '@/features/tools/tool-run-track'

import { forgetBarToolRun, rememberBarToolRun } from './bar-tool-run'

export interface ToolBarRunResult {
  record: ToolRecord
  isDuplicate: boolean
}

/**
 * Starts a bar run and remembers its id so upload inputs can show status.
 * A matching active run is reused and reported as a duplicate.
 */
export async function startToolBarRun(params: ToolBarRunParams): Promise<ToolBarRunResult> {
  const body = toolBarRunBody(params)
  const meta = metaOf(body)
  let active: ToolRecord | null = null

  if (!isNil(meta)) {
    active = activeRunRecordOf({ entries: runEntries, metas: runMeta, meta })
  }

  const record = await startToolRun(body)
  const isDuplicate = !isNil(active) && active.id === record.id

  rememberBarToolRun(params.kind, record.id)

  void trackToolRun(record.id)
    .onComplete()
    .then((finished) => {
      // A failed run stays remembered so the bar can show its error.
      if (finished.status !== 'failed') {
        forgetBarToolRun(params.kind, record.id)
      }
    })
    .catch(noop)

  return { record, isDuplicate }
}
