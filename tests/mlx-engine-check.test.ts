import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { beforeEach, describe, expect, it, vi } from 'vitest'

import { assertEngineRuns } from '@/server/mlx/engine-check'

const PYTHON = 'python/bin/python3.12'

let dir = ''

/** Stands in for Python. It gets the worker, the runtime and `check` as its last arguments. */
async function engineThatSays(script: string): Promise<void> {
  await fs.mkdir(path.join(dir, 'python/bin'), { recursive: true })
  await fs.writeFile(path.join(dir, PYTHON), `#!/bin/sh\n${script}\n`, { mode: 0o755 })
}

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mlx-check-'))
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe.skipIf(process.platform === 'win32')('check of a new engine', () => {
  it('accepts an engine whose runtimes all loaded their libraries', async () => {
    await engineThatSays(`[ "$5" = check ] && echo '{"type":"checked"}'`)

    await expect(assertEngineRuns(dir)).resolves.toBeUndefined()
  })

  it('refuses one that only says it is ready', async () => {
    await engineThatSays(`echo '{"type":"ready"}'`)

    await expect(assertEngineRuns(dir)).rejects.toThrow('stays in place')
  })

  it('refuses one where a single runtime misses a library', async () => {
    await engineThatSays(`[ "$4" = mlx-gen ] && exit 1; echo '{"type":"checked"}'`)

    await expect(assertEngineRuns(dir)).rejects.toThrow('stays in place')
  })
})
