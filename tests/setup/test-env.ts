import { mkdirSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { setFreeMemoryProbe } from '@/server/tools/onnx/memory-probe'

const realHome = os.homedir()

const root = path.join(
  os.tmpdir(),
  'upai-vitest',
  `${process.pid}-${process.env.VITEST_WORKER_ID ?? '0'}`,
)

mkdirSync(root, { recursive: true })

process.env.STORAGE_ROOT = root
process.env.HOME = root
process.env.USERPROFILE = root
process.env.UPAI_REAL_HOME = realHome

setFreeMemoryProbe(() => {
  return Number.MAX_SAFE_INTEGER
})

if (typeof document !== 'undefined') {
  // An unstubbed fetch must stay pending so SWR never retries after jsdom teardown.
  globalThis.fetch = () => {
    return new Promise<Response>(() => {})
  }
}
