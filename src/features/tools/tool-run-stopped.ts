import { isNil } from 'lodash-es'

import type { ToolCreateBody } from '@/core/api/tools'
import type { ToolRecord } from '@/core/schemas/tool-record'

import { runMeta, startToolRun, useToolRunStore } from './tool-run'
import { metaOf } from './tool-run-meta'

/**
 * Rebuilds the create body from a stored record, so it can run again.
 */
function bodyOfRecord(record: ToolRecord): ToolCreateBody {
  return {
    role: record.role,
    engine: record.engine,
    source: record.source,
    fromVersionId: record.fromVersionId ?? null,
    inputs: record.inputs,
    toolOptions: record.toolOptions,
    binding: record.binding,
  }
}

/**
 * Adds a builtin run the boot reconcile stopped, until the user dismisses it.
 */
export function adoptStoppedToolRun(record: ToolRecord): void {
  if (runMeta.has(record.id)) {
    return
  }

  const meta = metaOf(bodyOfRecord(record))

  if (isNil(meta)) {
    return
  }

  runMeta.set(record.id, meta)

  useToolRunStore.getState().update(record.id, {
    record,
    error: null,
    isDone: record.status === 'completed',
  })
}

/**
 * Starts the same source and options again under a new run.
 */
export async function rerunToolRun(id: string): Promise<void> {
  const meta = runMeta.get(id)

  if (isNil(meta)) {
    return
  }

  await startToolRun(meta.body)
}
