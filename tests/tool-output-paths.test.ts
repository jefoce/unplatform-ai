import fs from 'node:fs/promises'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { resolveToolOutputFile, toolOutputRef } from '@/server/jobs/tool-output-files'
import { STORAGE_ROOT } from '@/server/paths'

const INSIDE = path.join(STORAGE_ROOT, 'images', 'result.png')
const OUTSIDE = path.join(STORAGE_ROOT, '..', 'host-only', 'result.png')

describe('tool output refs', () => {
  it('stores an absolute path under the root relative to the root', async () => {
    await fs.mkdir(path.dirname(INSIDE), { recursive: true })
    await fs.writeFile(INSIDE, 'ok')

    expect(toolOutputRef(INSIDE)).toBe('images/result.png')
  })

  it('leaves a relative ref and a remote url unchanged', () => {
    expect(toolOutputRef('edits/abc/result.png')).toBe('edits/abc/result.png')
    expect(toolOutputRef('https://example.test/result.png')).toBe('https://example.test/result.png')
  })
})

describe('resolve tool output file', () => {
  it('resolves a stored relative ref under the storage root', () => {
    expect(resolveToolOutputFile('images/result.png')).toBe(INSIDE)
  })

  it('reads a legacy absolute path when it is under the storage root', () => {
    expect(resolveToolOutputFile(INSIDE)).toBe(INSIDE)
  })

  it('rejects a legacy absolute path outside the storage root', () => {
    expect(() => {
      resolveToolOutputFile(OUTSIDE)
    }).toThrow(/outside the storage root/)
  })

  it('rejects a relative ref that escapes the storage root', () => {
    expect(() => {
      resolveToolOutputFile('../host-only/result.png')
    }).toThrow(/outside the storage root/)
  })

  it('leaves a remote url unchanged', () => {
    const url = 'https://example.test/result.png'

    expect(resolveToolOutputFile(url)).toBe(url)
  })
})
