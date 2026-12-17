import fs from 'node:fs/promises'
import os from 'node:os'

import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => {
  return {}
})

const { browseDirectories } = await import('@/server/fs/browse')

describe('browseDirectories', () => {
  it('browses the home folder', async () => {
    const home = await fs.realpath(os.homedir())
    const result = await browseDirectories({ path: os.homedir() })

    expect(result.path).toBe(home)
  })

  it('refuses a system folder', async () => {
    if (process.platform === 'win32') {
      return
    }

    await expect(browseDirectories({ path: '/etc' })).rejects.toMatchObject({ status: 403 })
  })

  it('allows the mounted volumes root on macOS', async () => {
    if (process.platform !== 'darwin') {
      return
    }

    const result = await browseDirectories({ path: '/Volumes' })

    expect(result.path).toBe('/Volumes')
  })
})
