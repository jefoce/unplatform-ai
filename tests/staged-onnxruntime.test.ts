import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { assertStagedRuntime, countPhysicalRuntimes } from '../scripts/check-staged-onnxruntime.mjs'
import { packArchive } from '../scripts/lib/server-archive.mjs'

const roots: string[] = []

async function tempDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'staged-onnxruntime-test-'))

  roots.push(dir)

  return dir
}

afterEach(async () => {
  for (const root of roots.splice(0)) {
    await fs.rm(root, { recursive: true, force: true })
  }
})

/**
 * Writes `onnxruntime.dll` under each folder.
 * When true the second folder points at the first file instead of copying it.
 */
async function writeRuntimes(params: { root: string; isHardLinked: boolean }): Promise<void> {
  const { root, isHardLinked } = params
  const first = path.join(root, 'a', 'onnxruntime.dll')
  const second = path.join(root, 'b', 'onnxruntime.dll')

  await fs.mkdir(path.dirname(first), { recursive: true })
  await fs.mkdir(path.dirname(second), { recursive: true })
  await fs.writeFile(first, 'dll')

  if (isHardLinked) {
    await fs.link(first, second)

    return
  }

  await fs.writeFile(second, 'dll')
}

describe('countPhysicalRuntimes', () => {
  it('counts a hard link once and separate files twice', async () => {
    const root = await tempDir()

    const third = path.join(root, 'c', 'onnxruntime.dll')

    await writeRuntimes({ root, isHardLinked: true })
    await fs.mkdir(path.dirname(third), { recursive: true })
    await fs.writeFile(third, 'dll')

    expect(await countPhysicalRuntimes({ dir: root, name: 'onnxruntime.dll' })).toEqual({
      entries: 3,
      physical: 2,
    })
  })
})

describe('assertStagedRuntime', () => {
  it('accepts an archive whose dll entries share one file', async () => {
    const root = await tempDir()
    const source = path.join(root, 'source')
    const archive = path.join(root, 'server.tar.zst')

    await writeRuntimes({ root: source, isHardLinked: true })
    await packArchive(source, archive)

    expect(await assertStagedRuntime(archive)).toEqual({ entries: 2, physical: 1 })
  })

  it('rejects an archive with two separate dll files', async () => {
    const root = await tempDir()
    const source = path.join(root, 'source')
    const archive = path.join(root, 'server.tar.zst')

    await writeRuntimes({ root: source, isHardLinked: false })
    await packArchive(source, archive)

    await expect(assertStagedRuntime(archive)).rejects.toThrow(
      'Expected one onnxruntime.dll in the staged archive, found 2 entries sharing 2 files',
    )
  })
})
