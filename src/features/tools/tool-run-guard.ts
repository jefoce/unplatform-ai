'use client'

import { isEqual, isNil } from 'lodash-es'

import type { ToolCreateBody } from '@/core/api/tools'
import type { ToolRecord } from '@/core/schemas/tool-record'
import { isRunActive } from '@/core/tools/tool-types'

import type { ToolRunEntry, ToolRunMeta } from './tool-run-types'

interface ActiveRunRecordParams {
  entries: ReadonlyMap<string, ToolRunEntry>
  metas: ReadonlyMap<string, ToolRunMeta>
  meta: ToolRunMeta | null
}

/**
 * True when both requests run the same version with the same tool and options.
 */
function isSameRequest(first: ToolCreateBody, second: ToolCreateBody): boolean {
  return (
    (first.fromVersionId ?? null) === (second.fromVersionId ?? null) &&
    first.engine === second.engine &&
    isEqual(first.inputs, second.inputs) &&
    isEqual(first.toolOptions ?? null, second.toolOptions ?? null)
  )
}

/**
 * Record of an active run with the same request, so a repeat opens it.
 * A run with a different version or options is a new run.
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

    if (!isSameRequest(candidate.body, meta.body)) {
      continue
    }

    const entry = entries.get(id)

    if (isNil(entry) || !isNil(entry.error) || isNil(entry.record)) {
      continue
    }

    if (!isRunActive(entry.record.status)) {
      continue
    }

    return entry.record
  }

  return null
}
