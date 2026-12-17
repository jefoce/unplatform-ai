'use client'

import { find, isNil } from 'lodash-es'
import useSWR from 'swr'

import type { ToolRecord } from '@/core/schemas/tool-record'
import { toolKey, TOOLS_KEY } from '@/lib/api/swr-keys'
import { getTool, listTools } from '@/lib/api/tools'

import type { VersionRunSource } from './details-time'

const SWR_OPTIONS = { revalidateOnFocus: false, shouldRetryOnError: false }

function toolIdOf(source: VersionRunSource): string | null {
  if (source.kind !== 'tool') {
    return null
  }

  return source.toolId
}

function savedRecordIdOf(source: VersionRunSource): string | null {
  if (source.kind !== 'saved-tool') {
    return null
  }

  return source.recordId
}

/**
 * Tool run behind the viewed version: the run that added it, or the run that saved
 * a tool-made record. Null for a generated original or a pruned run.
 */
export function useVersionRun(source: VersionRunSource): ToolRecord | null {
  const toolId = toolIdOf(source)
  const savedRecordId = savedRecordIdOf(source)
  let runKey: string | null = null
  let listKey: string | null = null

  if (!isNil(toolId)) {
    runKey = toolKey(toolId)
  }

  if (!isNil(savedRecordId)) {
    listKey = TOOLS_KEY
  }

  const single = useSWR<ToolRecord>(
    runKey,
    () => {
      return getTool(toolId ?? '')
    },
    SWR_OPTIONS,
  )

  const list = useSWR<ToolRecord[]>(listKey, listTools, SWR_OPTIONS)

  if (!isNil(toolId)) {
    return single.data ?? null
  }

  if (isNil(savedRecordId) || isNil(list.data)) {
    return null
  }

  return (
    find(list.data, (run) => {
      return run.savedAs === savedRecordId
    }) ?? null
  )
}
