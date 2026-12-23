import { isNil } from 'lodash-es'

import type { ToolCreateBody } from '@/core/api/tools'
import {
  type ToolBindingInput,
  ToolBindingSchema,
  type ToolRecord,
  ToolSourceSchema,
} from '@/core/schemas/tool-record'
import { ToolInputsSchema } from '@/core/tools/tool-inputs'

import { runMeta, startToolRun, useToolRunStore } from './tool-run'
import { metaOf } from './tool-run-meta'

/**
 * Rebuilds the create body from a stored record, so it can run again.
 */
function bodyOfRecord(record: ToolRecord): ToolCreateBody | null {
  if (record.role === 'unknown' || record.engine === 'unknown') {
    return null
  }

  const parsed = ToolInputsSchema.safeParse(record.inputs)
  const parsedSource = ToolSourceSchema.safeParse(record.source)

  if (!parsed.success || !parsedSource.success) {
    return null
  }

  let binding: ToolBindingInput | undefined

  if (!isNil(record.binding)) {
    const parsedBinding = ToolBindingSchema.safeParse(record.binding)

    if (!parsedBinding.success) {
      return null
    }

    binding = parsedBinding.data
  }

  return {
    role: record.role,
    engine: record.engine,
    source: parsedSource.data,
    fromVersionId: record.fromVersionId ?? null,
    inputs: parsed.data,
    toolOptions: record.toolOptions,
    binding,
  }
}

/**
 * Adds a builtin run the boot reconcile stopped, until the user dismisses it.
 */
export function adoptStoppedToolRun(record: ToolRecord): void {
  if (runMeta.has(record.id)) {
    return
  }

  const body = bodyOfRecord(record)

  if (isNil(body)) {
    return
  }

  const meta = metaOf(body)

  if (isNil(meta)) {
    return
  }

  runMeta.set(record.id, meta)

  useToolRunStore.getState().update(record.id, {
    record,
    error: null,
    isDone: record.status === 'completed' || record.status === 'cancel_unconfirmed',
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
