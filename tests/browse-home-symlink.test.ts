import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => {
  return {}
})

const ROOT = await fs.mkdtemp(path.join(os.tmpdir(), 'browse-home-'))
const REAL_HOME = path.join(ROOT, 'real-home')
const HOME_LINK = path.join(ROOT, 'home-link')

await fs.mkdir(REAL_HOME)
await fs.symlink(REAL_HOME, HOME_LINK)

process.env.HOME = HOME_LINK

const { browseDirectories } = await import('@/server/fs/browse')

afterAll(async () => {
  await fs.rm(ROOT, { recursive: true, force: true })
})

describe('browseDirectories with a symlinked home', () => {
  it('resolves the home symlink and allows it', async () => {
    const result = await browseDirectories({ path: HOME_LINK })

    expect(result.path).toBe(await fs.realpath(REAL_HOME))
  })
})
