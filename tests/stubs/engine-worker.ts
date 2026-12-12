import type { Transferable, Worker } from 'node:worker_threads'

import type { EngineWorker } from '@/server/tools/onnx/engine-process'

/**
 * Wraps a real worker thread so a protocol test can run against the engine API.
 */
export function adaptWorker(worker: Worker): EngineWorker {
  return {
    pid: worker.threadId,
    rssBytes: 0,
    postMessage(message: unknown, transfer?: readonly Transferable[]) {
      worker.postMessage(message, transfer)
    },
    onMessage(listener) {
      worker.on('message', listener)
    },
    onError(listener) {
      worker.on('error', listener)
    },
    onExit(listener) {
      worker.on('exit', listener)
    },
    onceExit(listener) {
      worker.once('exit', listener)
    },
    unref() {
      worker.unref()
    },
    isReady() {
      return true
    },
    async terminate() {
      await worker.terminate()
    },
  }
}
