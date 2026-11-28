import type { EngineWorker } from '@/server/tools/onnx/engine-process'

export interface SilentWorker {
  worker: EngineWorker
  posted: Promise<void>
  isTerminated: () => boolean
}

/**
 * Engine worker that accepts a message and never answers.
 * The posted promise resolves on the first message so a test can abort mid request.
 */
export function createSilentWorker(): SilentWorker {
  const messageListeners: ((message: unknown) => void)[] = []
  const exitListeners: ((code: number | null) => void)[] = []
  let isTerminatedFlag = false
  let resolvePosted: (() => void) | undefined

  const posted = new Promise<void>((resolve) => {
    resolvePosted = resolve
  })

  const worker: EngineWorker = {
    pid: undefined,
    rssBytes: 0,
    postMessage: () => {
      resolvePosted?.()
    },
    onMessage: (listener) => {
      messageListeners.push(listener)
    },
    onError: () => {},
    onExit: (listener) => {
      exitListeners.push(listener)
    },
    onceExit: (listener) => {
      exitListeners.push(listener)
    },
    unref: () => {},
    terminate: async () => {
      isTerminatedFlag = true

      for (const listener of exitListeners.splice(0)) {
        listener(null)
      }
    },
    isReady: () => {
      return messageListeners.length > 0
    },
  }

  return {
    worker,
    posted,
    isTerminated: () => {
      return isTerminatedFlag
    },
  }
}
