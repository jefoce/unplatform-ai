import { describe, expect, it } from 'vitest'

import { chromePaths, resolveChrome } from './e2e/lib/find-chrome.mjs'

const chromeMac = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

describe('chromePaths', () => {
  it('lists the macOS Chrome and Chromium paths', () => {
    expect(chromePaths('darwin')).toContain(chromeMac)
    expect(chromePaths('darwin')).toContain('/Applications/Chromium.app/Contents/MacOS/Chromium')
  })

  it('lists the Linux and Windows paths', () => {
    expect(chromePaths('linux')).toContain('/usr/bin/google-chrome')
    expect(chromePaths('linux')).toContain('/usr/bin/chromium')

    expect(chromePaths('win32')).toContain(
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    )
  })

  it('returns no paths for an unknown platform', () => {
    expect(chromePaths('aix')).toEqual([])
  })
})

describe('resolveChrome', () => {
  it('uses CHROME_PATH before the standard paths', async () => {
    const found = await resolveChrome({
      explicit: '/custom/chrome',
      platform: 'darwin',
      isFile: (file: string) => {
        return Promise.resolve(file === '/custom/chrome')
      },
    })

    expect(found).toBe('/custom/chrome')
  })

  it('fails loudly when CHROME_PATH points at a missing binary', async () => {
    await expect(
      resolveChrome({
        explicit: '/missing/chrome',
        platform: 'darwin',
        isFile: () => {
          return Promise.resolve(false)
        },
      }),
    ).rejects.toThrow('/missing/chrome')
  })

  it('falls back to the first standard path that exists', async () => {
    const found = await resolveChrome({
      platform: 'darwin',
      isFile: (file: string) => {
        return Promise.resolve(file === chromeMac)
      },
    })

    expect(found).toBe(chromeMac)
  })

  it('fails when no standard path exists', async () => {
    await expect(
      resolveChrome({
        platform: 'darwin',
        isFile: () => {
          return Promise.resolve(false)
        },
      }),
    ).rejects.toThrow('No Chrome or Chromium binary found')
  })
})
