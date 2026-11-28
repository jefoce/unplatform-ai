'use client'

import { noop } from 'lodash-es'

import type { ToolRecord } from '@/core/schemas/tool-record'
import { startToolRun, trackToolRun } from '@/features/tools/tool-run'

import { forgetBarToolRun, rememberBarToolRun } from './bar-tool-run'
import { toolBarRunBody, type ToolBarRunParams } from './tool-bar-body'

/**
 * Starts a bar run and remembers its id so upload inputs can show status.
 */
export async function startToolBarRun(params: ToolBarRunParams): Promise<ToolRecord> {
  const record = await startToolRun(toolBarRunBody(params))

  rememberBarToolRun(params.kind, record.id)

  void trackToolRun(record.id)
    .onComplete()
    .catch(noop)
    .finally(() => {
      forgetBarToolRun(params.kind, record.id)
    })

  return record
}
