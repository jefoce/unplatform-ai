import 'server-only'

import { isNil } from 'lodash-es'

import { isOneOf } from '@/core/guards'
import { type ToolRecord, ToolRecordSchema } from '@/core/schemas/tool-record'
import { TOOL_ACTIVE_STATUSES, toolErrorText } from '@/core/tools/tool-types'

import { removeOwnedOrQueue } from '../fs/cleanup-queue'
import { writeJsonAtomic } from '../fs/json-file'
import { isUuid } from '../fs/media-ref'
import { toolRecordPath, TOOLS_DIR } from '../paths'
import { withLock } from '../sync/lock'
import { logToolStatus } from '../tool-log'
import { type JsonDirChange, jsonDirStore } from './json-dir-store'

const store = jsonDirStore<ToolRecord>({
  key: 'toolIndex',
  dir: TOOLS_DIR,
  fileOf: toolRecordPath,
  schema: ToolRecordSchema,
})

/**
 * Notifies on every tool index write.
 */
export function onToolChange(listener: (change: JsonDirChange) => void): () => void {
  return store.onChange(listener)
}

export async function listTools(): Promise<ToolRecord[]> {
  return store.list()
}

export async function getTool(id: string): Promise<ToolRecord | null> {
  if (!isUuid(id)) {
    return null
  }

  return store.get(id)
}

/**
 * Reads the record file itself, so a cached index cannot feed a locked patch.
 */
export async function loadTool(id: string): Promise<ToolRecord | null> {
  if (!isUuid(id)) {
    return null
  }

  return store.read(id)
}

export async function saveTool(record: ToolRecord): Promise<ToolRecord> {
  const saved: ToolRecord = { ...record, updatedAt: new Date().toISOString() }

  await writeJsonAtomic({ file: toolRecordPath(record.id), data: saved })
  await store.remember(saved)

  return saved
}

/**
 * Reads, patches and saves one record under its lock.
 */
export async function updateTool(
  id: string,
  patch: (record: ToolRecord) => ToolRecord | null,
): Promise<ToolRecord | null> {
  return withLock(`tool:${id}`, async () => {
    const current = await loadTool(id)

    if (isNil(current)) {
      return null
    }

    const next = patch(current)

    if (isNil(next)) {
      return null
    }

    const saved = await saveTool(next)
    const isFailed = saved.status === 'failed'
    let logError = ''

    if (isFailed) {
      logError = toolErrorText(saved.error)
    }

    logToolStatus({
      id: saved.id,
      role: saved.role,
      from: current.status,
      to: saved.status,
      startedAt: current.startedAt ?? null,
      error: logError,
    })

    return saved
  })
}

export async function deleteTool(id: string): Promise<void> {
  if (!isUuid(id)) {
    return
  }

  await withLock(`tool:${id}`, async () => {
    await removeOwnedOrQueue(toolRecordPath(id))
    await store.forget(id)
  })
}

export async function listActiveTools(): Promise<ToolRecord[]> {
  const records = await listTools()

  return records.filter((record) => {
    return isOneOf(TOOL_ACTIVE_STATUSES, record.status)
  })
}
