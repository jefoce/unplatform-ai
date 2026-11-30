'use client'

import { isNil } from 'lodash-es'

import type { ToolRecord } from '@/core/schemas/tool-record'

import type { ToolRunEntry, ToolRunMeta } from './tool-run-types'

interface ActiveRunRecordParams {
  entries: ReadonlyMap<string, ToolRunEntry>
  metas: ReadonlyMap<string, ToolRunMeta>
  meta: ToolRunMeta | null
}

/**
 * Record of the active run for one record and tool, so a second start opens it.
 */
export function activeRunRecordOf(params: ActiveRunRecordParams): ToolRecord | null {
  const { entries, metas, meta } = params

  if (isNil(meta)) {
    return null
  }

  for (const [id, candidate] of metas) {
    if (candidate.recordId !== meta.recordId || candidate.kind !== meta.kind) {
      continue
    }

    const entry = entries.get(id)

    if (isNil(entry) || entry.isDone || !isNil(entry.error) || isNil(entry.record)) {
      continue
    }

    return entry.record
  }

  return null
}
