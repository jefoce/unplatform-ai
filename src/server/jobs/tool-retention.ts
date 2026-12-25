import 'server-only'

import { isEmpty, isNil } from 'lodash-es'

import { UPLOAD_CLEANUP_MS } from '@/core/constants'
import { isOneOf } from '@/core/guards'
import { isRecordSource, type ToolRecord } from '@/core/schemas/tool-record'

import { readEditStackStrict } from '../repos/edit-stacks'
import { deleteTool, listTools } from '../repos/tools'
import { forgetProviderCancel } from './tool-cancel'

const STALE_TOOL_STATUSES = ['cancelled', 'failed'] as const

/**
 * True when a run failed or was cancelled, saved nothing, and aged out.
 */
function isPrunable(record: ToolRecord, cutoff: number): boolean {
  if (!isOneOf(STALE_TOOL_STATUSES, record.status)) {
    return false
  }

  if (!isEmpty(record.outputs) || !isNil(record.savedAs)) {
    return false
  }

  return Date.parse(record.updatedAt) < cutoff
}

/**
 * True when a version in the source record still names this run, or when nobody can tell.
 */
async function isReferenced(record: ToolRecord): Promise<boolean> {
  if (!isRecordSource(record.source)) {
    return false
  }

  try {
    const stack = await readEditStackStrict(record.source.recordId)
    const versions = stack?.versions ?? []

    return versions.some((version) => {
      return version.toolId === record.id
    })
  } catch {
    return true
  }
}

/**
 * Deletes cancelled and failed runs that never saved an output.
 * Uses the same retention as the other temp files and keeps referenced runs.
 */
export async function sweepStaleToolRecords(now = Date.now()): Promise<number> {
  const cutoff = now - UPLOAD_CLEANUP_MS
  const records = await listTools()
  let removed = 0

  for (const record of records) {
    if (!isPrunable(record, cutoff)) {
      continue
    }

    if (await isReferenced(record)) {
      continue
    }

    await deleteTool(record.id)
    forgetProviderCancel(record.id)
    removed += 1
  }

  return removed
}
