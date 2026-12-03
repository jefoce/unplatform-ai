import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import {
  canonicalizeOnnxRuntime,
  collapseVersionedDylib,
} from '../scripts/lib/onnxruntime-dylib.mjs'
import { packArchive, unpackArchive } from '../scripts/prepare-desktop.mjs'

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

    if (process.platform === 'win32') {
      expect(stat.isSymbolicLink()).toBe(false)
      expect(stat.nlink).toBeGreaterThanOrEqual(2)
    } else {
      expect(stat.isSymbolicLink()).toBe(true)
      expect(await fs.readlink(versioned)).toBe('libonnxruntime.1.dylib')
    }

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

describe('canonicalizeOnnxRuntime on Windows', () => {
  it('hard links the traced copy so the packer stores one file', async () => {
    const root = await tempDir()
    const resources = path.join(root, 'resources')
    const binRelative = path.join('bin', 'napi-v6', 'win32', 'x64')
    const canonical = path.join(resources, 'node_modules', 'onnxruntime-node')
    const hashed = path.join(resources, '.next', 'node_modules', 'onnxruntime-node-abc123')
    const sourceBin = path.join(root, 'source', 'onnxruntime-node', binRelative)
    const archive = path.join(root, 'server.tar.zst')
    const out = path.join(root, 'out')

    for (const packageRoot of [canonical, hashed]) {
      const bin = path.join(packageRoot, binRelative)

      await fs.mkdir(path.join(packageRoot, 'dist'), { recursive: true })
      await fs.mkdir(bin, { recursive: true })
      await fs.writeFile(path.join(packageRoot, 'dist', 'index.js'), '')
      await fs.writeFile(path.join(bin, 'onnxruntime_binding.node'), 'binding')
      await fs.writeFile(path.join(bin, 'onnxruntime.dll'), 'runtime-bytes')
    }

    await fs.mkdir(sourceBin, { recursive: true })
    await fs.writeFile(path.join(sourceBin, 'onnxruntime_binding.node'), 'binding')
    await fs.writeFile(path.join(sourceBin, 'onnxruntime.dll'), 'runtime-bytes')
    await fs.writeFile(path.join(sourceBin, 'libonnxruntime.1.dylib'), 'runtime-bytes')
    await fs.writeFile(path.join(sourceBin, 'libonnxruntime.1.31.1.dylib'), 'runtime-bytes')

    await canonicalizeOnnxRuntime({
      resourcesDir: resources,
      sourceBin,
      binRelative,
      windows: true,
    })

    const canonicalBin = path.join(canonical, binRelative)
    const hashedBin = path.join(hashed, binRelative)
    const canonicalDll = await fs.stat(path.join(canonicalBin, 'onnxruntime.dll'))
    const hashedDll = await fs.stat(path.join(hashedBin, 'onnxruntime.dll'))
    const hashedLink = await fs.lstat(hashed)
    const versioned = await fs.lstat(path.join(canonicalBin, 'libonnxruntime.1.31.1.dylib'))

    expect(hashedLink.isSymbolicLink()).toBe(false)
    expect(versioned.isSymbolicLink()).toBe(false)
    expect(hashedDll.ino).toBe(canonicalDll.ino)
    expect(hashedDll.nlink).toBeGreaterThanOrEqual(2)

    await packArchive(resources, archive)
    await fs.mkdir(out)
    await unpackArchive(archive, out)

    const outCanonical = path.join(out, 'node_modules', 'onnxruntime-node', binRelative)

    const outHashed = path.join(
      out,
      '.next',
      'node_modules',
      'onnxruntime-node-abc123',
      binRelative,
    )

    const outCanonicalDll = await fs.stat(path.join(outCanonical, 'onnxruntime.dll'))
    const outHashedDll = await fs.stat(path.join(outHashed, 'onnxruntime.dll'))

    expect(outHashedDll.ino).toBe(outCanonicalDll.ino)
  })
})
