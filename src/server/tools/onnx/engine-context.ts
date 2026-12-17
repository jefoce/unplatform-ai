import 'server-only'

import { AsyncLocalStorage } from 'node:async_hooks'

const storage = new AsyncLocalStorage<string>()

/**
 * Runs a tool job with the record id its engine log lines carry.
 */
export function runWithEngineRecord<T>(recordId: string, task: () => T): T {
  return storage.run(recordId, task)
}

/**
 * Record id of the tool job that started the engine, when one did.
 */
export function engineRecordId(): string | undefined {
  return storage.getStore()
}
