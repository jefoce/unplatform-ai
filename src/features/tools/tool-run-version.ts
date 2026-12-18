import { isNil } from 'lodash-es'
import { mutate } from 'swr'

import { TOOL_RUN_POLL_MS } from '@/core/constants'
import { isNonEmptyString } from '@/core/guards'
import type { EditStack } from '@/core/schemas/edit-stack'
import type { ToolRecord } from '@/core/schemas/tool-record'
import { toolMaxWaitMs, type ToolRole } from '@/core/tools/tool-types'
import { getEditStack } from '@/lib/api/edits'
import { editStackKey } from '@/lib/api/swr-keys'
import { ApiError } from '@/lib/fetcher'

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
  if (record.role === 'unknown') {
    return null
  }

  return ROLE_VERSION_TOOL_IDS[record.role] ?? null
}

/**
 * True when an edit stack request failed because the record has no stack.
 */
export function isStackNotFound(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404
}

/**
 * Edit stack of a record, or null when it has none yet.
 */
export async function readRunStack(recordId: string): Promise<EditStack | null> {
  try {
    return await getEditStack(recordId)
  } catch (error) {
    if (isStackNotFound(error)) {
      return null
    }

    throw error
  }
}

/**
 * Version written by a run of this tool, or null when none matches.
 */
async function findRunVersion(record: ToolRecord, recordId: string): Promise<string | null> {
  const stack = await readRunStack(recordId)

  if (isNil(stack)) {
    return null
  }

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

  if (isNil(recordId) || record.status !== 'completed' || record.outcome === 'no-faces') {
    return null
  }

  return findRunVersion(record, recordId)
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

interface WaitForRunVersionParams {
  record: ToolRecord
  recordId: string
}

/**
 * Polls until a finished run's version appears, or returns null when no stack exists.
 */
export async function waitForRunVersion(params: WaitForRunVersionParams): Promise<string | null> {
  const { record, recordId } = params
  const deadline = Date.now() + toolMaxWaitMs(record.role)

  for (;;) {
    await mutate(editStackKey(recordId)).catch((error: unknown) => {
      if (!isStackNotFound(error)) {
        throw error
      }
    })

    const stack = await readRunStack(recordId)

    if (isNil(stack)) {
      return null
    }

    const versionId = await findRunVersion(record, recordId)

    if (!isNil(versionId)) {
      return versionId
    }

    if (Date.now() >= deadline) {
      throw new Error('The new edit version did not appear')
    }

    await sleep(TOOL_RUN_POLL_MS)
  }
}
