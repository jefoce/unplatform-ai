import { isNil } from 'lodash-es'

import { isNonEmptyString } from '@/core/guards'
import type { ToolRecord } from '@/core/schemas/tool-record'
import type { ToolRole } from '@/core/tools/tool-types'
import { getEditStack } from '@/lib/api/edits'

/**
 * Source record id of a run, or null for an upload source.
 */
export function sourceRecordId(record: ToolRecord): string | null {
  const { source } = record
  const value = 'recordId' in source ? source.recordId : null

  if (!isNonEmptyString(value)) {
    return null
  }

  return value
}

// Built-in tools that keep a fixed version toolId instead of the run id.
const ROLE_VERSION_TOOL_IDS: Partial<Record<ToolRole, string>> = {
  restore: 'restore',
  blur_background: 'blur-background',
  smooth_motion: 'smooth-motion',
  clean_up: 'clean-up',
}

function versionToolIdOf(record: ToolRecord): string | null {
  return ROLE_VERSION_TOOL_IDS[record.role] ?? null
}

/**
 * Version written by a run of this tool, or null when none matches.
 */
export async function findRunVersion(record: ToolRecord, recordId: string): Promise<string | null> {
  const stack = await getEditStack(recordId)

  const byId = stack.versions.find((entry) => {
    return entry.toolId === record.id
  })

  if (!isNil(byId)) {
    return byId.id
  }

  const roleToolId = versionToolIdOf(record)

  if (isNil(roleToolId)) {
    return null
  }

  for (let index = stack.versions.length - 1; index >= 0; index -= 1) {
    const entry = stack.versions[index]

    if (!isNil(entry) && entry.toolId === roleToolId) {
      return entry.id
    }
  }

  return null
}

/**
 * Version written by a finished run, or null when the run wrote none.
 */
export async function findToolVersion(record: ToolRecord): Promise<string | null> {
  const recordId = sourceRecordId(record)

  if (isNil(recordId) || record.outcome === 'no-faces') {
    return null
  }

  return findRunVersion(record, recordId)
}
