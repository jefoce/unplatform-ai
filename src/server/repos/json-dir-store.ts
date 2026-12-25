import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

import { compact, isNil } from 'lodash-es'
import type { ZodType } from 'zod'

import type { HasId } from '@/core/utility-types'

import { readJson, readJsonStrict } from '../fs/json-file'
import { listRecordFileNamesStrict } from '../fs/record-files'
import { globalState } from '../global-state'

export const JSON_DIR_CHANGES = ['remember', 'forget'] as const

export type JsonDirChangeKind = (typeof JSON_DIR_CHANGES)[number]

export interface JsonDirChange {
  id: string
  kind: JsonDirChangeKind
}

interface IndexState<T> {
  map: Map<string, T>
  dirMtimeMs: number
  loaded: boolean
  writeSeq: number
  idSeq: Map<string, number>
  loading: Promise<Map<string, T>> | null
  listeners: Set<(change: JsonDirChange) => void>

  /**
   * Files the last load could not read. The list is not complete while one is left.
   */
  unreadable: Set<string>
  isListed: boolean
}

export interface JsonDirStore<T extends HasId> {
  list(): Promise<T[]>

  /**
   * Every record, or an error when one or the directory cannot be read. For a step that
   * deletes something because no record uses it.
   */
  listComplete(): Promise<T[]>
  get(id: string): Promise<T | null>
  read(id: string): Promise<T | null>
  remember(item: T): Promise<void>
  forget(id: string): Promise<void>
  revision(): number
  onChange(listener: (change: JsonDirChange) => void): () => void
}

interface JsonDirStoreParams<T> {
  key: string
  dir: string
  fileOf: (id: string) => string
  schema: ZodType<T>
}

interface JsonDirLoadParams<T> {
  state: IndexState<T>
  dir: string
  schema: ZodType<T>
}

interface JsonDirReloadParams<T> extends JsonDirLoadParams<T> {
  mtimeMs: number
}

function directoryMtime(dir: string): Promise<number> {
  return fs.stat(dir).then(
    (stats) => {
      return stats.mtimeMs
    },
    () => {
      return 0
    },
  )
}

function notifyAll(listeners: Set<(change: JsonDirChange) => void>, change: JsonDirChange): void {
  for (const listener of listeners) {
    listener(change)
  }
}

async function load<T extends HasId>(params: JsonDirLoadParams<T>): Promise<Map<string, T>> {
  const { state, dir } = params
  const mtimeMs = await directoryMtime(dir)

  if (state.loaded && state.dirMtimeMs === mtimeMs) {
    return state.map
  }

  if (state.loading) {
    return state.loading
  }

  const pending = reload({ ...params, mtimeMs }).finally(() => {
    state.loading = null
  })

  state.loading = pending

  return pending
}

function missedNames(names: string[], records: readonly unknown[]): Set<string> {
  return new Set(
    names.filter((_name, index) => {
      return isNil(records[index])
    }),
  )
}

/**
 * Merges the directory into the index.
 * Writes that landed after the first read win over the older copy on disk.
 */
async function reload<T extends HasId>(params: JsonDirReloadParams<T>): Promise<Map<string, T>> {
  const { state, dir, schema, mtimeMs } = params
  const seqAtStart = state.writeSeq

  const names = await listRecordFileNamesStrict(dir).catch(() => {
    return null
  })

  // Without a listing the records known so far stay, and the next call tries again.
  if (isNil(names)) {
    state.isListed = false
    state.dirMtimeMs = -1

    return state.map
  }

  const records: (T | null)[] = await Promise.all(
    names.map((name) => {
      return readJson(path.join(dir, name), schema)
    }),
  )

  const readable = compact(records)
  const byId = new Map<string, T>()

  for (const record of readable) {
    byId.set(record.id, record)
  }

  for (const [id, seq] of state.idSeq) {
    if (seq <= seqAtStart) {
      continue
    }

    const current = state.map.get(id)

    if (current) {
      byId.set(id, current)
    } else {
      byId.delete(id)
    }
  }

  state.map = byId
  state.unreadable = missedNames(names, records)
  state.isListed = true
  state.loaded = true

  if (state.writeSeq === seqAtStart) {
    state.dirMtimeMs = mtimeMs
  } else {
    state.dirMtimeMs = await directoryMtime(dir)
  }

  return state.map
}

/**
 * Reads the files the last load missed, or throws when one still cannot be read.
 */
async function readMissed<T extends HasId>(params: JsonDirLoadParams<T>): Promise<void> {
  const { state, dir, schema } = params

  if (!state.isListed) {
    throw new Error(`Unreadable directory: ${dir}`)
  }

  for (const name of state.unreadable) {
    if (!state.map.has(path.basename(name, '.json'))) {
      const record = await readJsonStrict(path.join(dir, name), schema)

      if (!isNil(record)) {
        state.map.set(record.id, record)
      }
    }

    state.unreadable.delete(name)
  }
}

/**
 * Indexes `<id>.json` files in one directory, reloading when its mtime changes.
 */
export function jsonDirStore<T extends HasId>(params: JsonDirStoreParams<T>): JsonDirStore<T> {
  const { key, dir, fileOf, schema } = params

  const state = globalState<IndexState<T>>(key, () => {
    return {
      map: new Map(),
      dirMtimeMs: -1,
      loaded: false,
      writeSeq: 0,
      idSeq: new Map(),
      loading: null,
      listeners: new Set(),
      unreadable: new Set(),
      isListed: false,
    }
  })

  function markWrite(id: string): void {
    state.writeSeq += 1
    state.idSeq.set(id, state.writeSeq)
  }

  function read(id: string): Promise<T | null> {
    return readJson(fileOf(id), schema)
  }

  async function refreshMtime(): Promise<void> {
    if (!state.loaded) {
      return
    }

    state.dirMtimeMs = await directoryMtime(dir)
  }

  return {
    async list() {
      return Array.from((await load({ state, dir, schema })).values())
    },
    async listComplete() {
      await load({ state, dir, schema })
      await readMissed({ state, dir, schema })

      return Array.from(state.map.values())
    },
    async get(id) {
      const cached = state.map.get(id)

      if (cached) {
        return cached
      }

      const record = await read(id)

      if (record) {
        state.map.set(id, record)
      }

      return record
    },
    read,
    async remember(item) {
      markWrite(item.id)
      state.map.set(item.id, item)
      await refreshMtime()
      notifyAll(state.listeners, { id: item.id, kind: 'remember' })
    },
    async forget(id) {
      markWrite(id)
      state.map.delete(id)
      await refreshMtime()
      notifyAll(state.listeners, { id, kind: 'forget' })
    },
    revision() {
      return state.writeSeq
    },
    onChange(listener) {
      state.listeners.add(listener)

      return () => {
        state.listeners.delete(listener)
      }
    },
  }
}
