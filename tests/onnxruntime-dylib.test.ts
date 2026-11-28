import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { collapseVersionedDylib } from '../scripts/lib/onnxruntime-dylib.mjs'

const roots: string[] = []

async function tempDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'onnx-dylib-'))

  roots.push(dir)

  return dir
}

afterEach(async () => {
  const dirs = roots.splice(0)

  await Promise.all(
    dirs.map((dir) => {
      return fs.rm(dir, { recursive: true, force: true })
    }),
  )
})

describe('collapseVersionedDylib', () => {
  it('turns an identical versioned copy into a link to the plain file', async () => {
    const dir = await tempDir()
    const plain = path.join(dir, 'libonnxruntime.1.dylib')
    const versioned = path.join(dir, 'libonnxruntime.1.31.1.dylib')

    await fs.writeFile(plain, 'runtime-bytes')
    await fs.writeFile(versioned, 'runtime-bytes')

    await collapseVersionedDylib(dir)

    const stat = await fs.lstat(versioned)
    const content = await fs.readFile(versioned, 'utf8')

    expect(stat.isSymbolicLink()).toBe(true)
    expect(await fs.readlink(versioned)).toBe('libonnxruntime.1.dylib')
    expect(content).toBe('runtime-bytes')
  })

  it('leaves copies alone when their sizes differ', async () => {
    const dir = await tempDir()
    const versioned = path.join(dir, 'libonnxruntime.1.31.1.dylib')

    await fs.writeFile(path.join(dir, 'libonnxruntime.1.dylib'), 'short')
    await fs.writeFile(versioned, 'a different length')

    await collapseVersionedDylib(dir)

    const stat = await fs.lstat(versioned)

    expect(stat.isSymbolicLink()).toBe(false)
  })
})
