import path from 'node:path'
import type * as NodeUrl from 'node:url'

import { beforeEach, describe, expect, it, vi } from 'vitest'

import { projectRoot } from '../scripts/lib/root.mjs'

const host = vi.hoisted(() => {
  return { isWindows: process.platform === 'win32' }
})

vi.mock('node:url', async (importOriginal) => {
  const actual = await importOriginal<typeof NodeUrl>()

  return {
    ...actual,
    fileURLToPath: (url: URL | string, options?: NodeUrl.FileUrlToPathOptions) => {
      // Without an explicit target, fileURLToPath follows the host platform.
      const isWindows = options?.windows ?? host.isWindows

      return actual.fileURLToPath(url, { windows: isWindows })
    },
  }
})

const WIN_URL = 'file:///D:/a/unplatform-ai/scripts/lib/root.mjs'

describe('script root helper', () => {
  beforeEach(() => {
    // Run both cases under Windows host rules on every OS.
    host.isWindows = true
  })

  it('turns a win32 file URL into a drive path without a leading slash', () => {
    const root = projectRoot(WIN_URL, 'win32')

    expect(root).toBe('D:\\a\\unplatform-ai')
    expect(root.startsWith('/')).toBe(false)
    expect(path.win32.isAbsolute(root)).toBe(true)
    expect(path.win32.dirname(root)).toBe('D:\\a')
    expect(path.win32.join(root, 'src', 'index.ts')).toBe('D:\\a\\unplatform-ai\\src\\index.ts')
  })

  it('keeps the posix path on a posix platform', () => {
    const root = projectRoot('file:///Users/dev/unplatform-ai/scripts/lib/root.mjs', 'linux')

    expect(root).toBe('/Users/dev/unplatform-ai')
    expect(path.posix.isAbsolute(root)).toBe(true)
  })
})
