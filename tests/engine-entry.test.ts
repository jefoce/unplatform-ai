import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { engineEntry } from '@/server/tools/onnx/engine-process'

const roots: string[] = []

function tempRoot(): string {
  const root = mkdtempSync(path.join(os.tmpdir(), 'engine-entry-'))

  roots.push(root)

  return root
}

afterEach(() => {
  vi.restoreAllMocks()

  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true })
  }
})

describe('engineEntry', () => {
  it('uses the built engines directory when the cwd has one', () => {
    const root = tempRoot()
    const entry = path.join(root, 'engines', 'upscale', 'session-worker.mjs')

    mkdirSync(path.dirname(entry), { recursive: true })
    writeFileSync(entry, '')
    vi.spyOn(process, 'cwd').mockReturnValue(root)

    expect(engineEntry('upscale')).toBe(entry)
  })

  it('falls back to the source worker', () => {
    vi.spyOn(process, 'cwd').mockReturnValue(tempRoot())

    const entry = engineEntry('upscale')

    expect(entry).toContain(path.join('src', 'server', 'tools', 'upscale', 'session-worker.mjs'))
    expect(existsSync(entry)).toBe(true)
  })
})
