import { parentPort, workerData } from 'node:worker_threads'

/**
 * Built-in executors are keyed by role.
 * Later items fill this registry.
 */
const EXECUTORS = new Map()

async function run(job) {
  const executor = EXECUTORS.get(job.role)

  if (!executor) {
    throw new Error(`No built-in executor for role "${job.role}"`)
  }

  const outputs = await executor(job)

  return outputs ?? []
}

run(workerData).then(
  (outputs) => {
    parentPort.postMessage({ ok: true, outputs })
  },
  (error) => {
    const message = error instanceof Error ? error.message : String(error)

    parentPort.postMessage({ ok: false, error: message })
  },
)
