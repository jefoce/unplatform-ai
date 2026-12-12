import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { assertStagedRuntime, countPhysicalRuntimes } from '../scripts/check-staged-onnxruntime.mjs'
import { packArchive } from '../scripts/lib/server-archive.mjs'

const roots: string[] = []
const RUNTIME_DLLS = ['onnxruntime.dll', 'DirectML.dll', 'dxcompiler.dll']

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
 * Writes a binding and the three Windows DLLs in folders a and b.
 * When true the second onnxruntime.dll points at the first file instead of copying it.
 */
async function writeRuntimes(params: { root: string; isHardLinked: boolean }): Promise<void> {
  const { root, isHardLinked } = params
  const first = path.join(root, 'a')
  const second = path.join(root, 'b')

  for (const dir of [first, second]) {
    await fs.mkdir(dir, { recursive: true })
    await fs.writeFile(path.join(dir, 'onnxruntime_binding.node'), 'binding')
  }

  for (const name of RUNTIME_DLLS) {
    await fs.writeFile(path.join(first, name), `${name}-bytes`)
  }

  await fs.writeFile(path.join(second, 'DirectML.dll'), 'DirectML.dll-bytes')
  await fs.writeFile(path.join(second, 'dxcompiler.dll'), 'dxcompiler.dll-bytes')

  if (isHardLinked) {
    await fs.link(path.join(first, 'onnxruntime.dll'), path.join(second, 'onnxruntime.dll'))

    return
  }

  await fs.writeFile(path.join(second, 'onnxruntime.dll'), 'onnxruntime.dll-bytes')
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

  it('rejects a binding missing a Windows runtime dll', async () => {
    const root = await tempDir()
    const source = path.join(root, 'source')
    const archive = path.join(root, 'server.tar.zst')
    const first = path.join(source, 'a')
    const second = path.join(source, 'b')

    for (const dir of [first, second]) {
      await fs.mkdir(dir, { recursive: true })
      await fs.writeFile(path.join(dir, 'onnxruntime_binding.node'), 'binding')
    }

    for (const name of RUNTIME_DLLS) {
      await fs.writeFile(path.join(first, name), `${name}-bytes`)
    }

    await fs.link(path.join(first, 'onnxruntime.dll'), path.join(second, 'onnxruntime.dll'))
    await fs.writeFile(path.join(second, 'dxcompiler.dll'), 'dxcompiler.dll-bytes')

    await packArchive(source, archive)

    await expect(assertStagedRuntime(archive)).rejects.toThrow('Missing DirectML.dll beside')
  })

  it('rejects a staged archive whose runtime has no binding', async () => {
    const root = await tempDir()
    const source = path.join(root, 'source')
    const archive = path.join(root, 'server.tar.zst')

    await fs.mkdir(source, { recursive: true })

    for (const name of RUNTIME_DLLS) {
      await fs.writeFile(path.join(source, name), `${name}-bytes`)
    }

    await packArchive(source, archive)

    await expect(assertStagedRuntime(archive)).rejects.toThrow(
      'Expected at least one onnxruntime_binding.node',
    )
  })
})
