import 'server-only'

import { execFile } from 'node:child_process'
import path from 'node:path'
import { promisify } from 'node:util'

import type { MlxRuntime } from '@/core/mlx/mlx-layouts'

import { parseMessage } from './worker-messages'

const run = promisify(execFile)

/** What the engine archive holds. Audio models have a layout here, and no runtime yet. */
const ENGINE_RUNTIMES = ['mflux', 'ltx-2-mlx', 'mlx-gen'] satisfies MlxRuntime[]

/** The first start of a new Python reads thousands of files. */
const START_TIMEOUT_MS = 3 * 60_000

/** Every runtime loads all of its libraries once, without a model. */
export async function assertEngineRuns(dir: string): Promise<void> {
  for (const runtime of ENGINE_RUNTIMES) {
    await assertRuntime(dir, runtime)
  }
}

async function assertRuntime(dir: string, runtime: MlxRuntime): Promise<void> {
  const python = path.join(dir, 'python/bin/python3.12')

  const started = run(python, ['-I', '-B', path.join(dir, 'worker.py'), runtime, 'check'], {
    cwd: dir,
    env: { PATH: '/usr/bin:/bin', HOME: dir, LANG: 'en_US.UTF-8', NODE_ENV: 'production' },
    timeout: START_TIMEOUT_MS,
  })

  const { stdout } = await started.catch((error: unknown) => {
    console.error('[mlx] the new engine does not start', runtime, error)

    return { stdout: '' }
  })

  if (parseMessage(stdout)?.type !== 'checked') {
    throw new Error('The engine does not start on this Mac. The version before stays in place.')
  }
}
