import 'server-only'

import { execFile } from 'node:child_process'
import path from 'node:path'
import { promisify } from 'node:util'

import type { MlxRuntime } from '@/core/mlx/mlx-layouts'

const run = promisify(execFile)

/** What the engine archive holds. Audio models have a layout here, and no runtime yet. */
const ENGINE_RUNTIMES = ['mflux', 'ltx-2-mlx', 'mlx-gen'] satisfies MlxRuntime[]

/** The first start of a new Python reads thousands of files. */
const START_TIMEOUT_MS = 3 * 60_000

/** Starts every runtime once. It says it is ready, and ends because nobody writes to it. */
export async function assertEngineRuns(dir: string): Promise<void> {
  for (const runtime of ENGINE_RUNTIMES) {
    await assertRuntime(dir, runtime)
  }
}

async function assertRuntime(dir: string, runtime: MlxRuntime): Promise<void> {
  const python = path.join(dir, 'python/bin/python3.12')

  const started = run(python, ['-I', '-B', path.join(dir, 'worker.py'), runtime], {
    cwd: dir,
    env: { PATH: '/usr/bin:/bin', HOME: dir, LANG: 'en_US.UTF-8', NODE_ENV: 'production' },
    timeout: START_TIMEOUT_MS,
  })

  started.child.stdin?.end()

  const { stdout } = await started.catch((error: unknown) => {
    console.error('[mlx] the new engine does not start', runtime, error)

    return { stdout: '' }
  })

  if (!stdout.includes('"ready"')) {
    throw new Error('The engine does not start on this Mac. The version before stays in place.')
  }
}
