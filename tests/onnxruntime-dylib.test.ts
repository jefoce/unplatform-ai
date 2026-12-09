import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import {
  canonicalizeOnnxRuntime,
  collapseVersionedDylib,
  ensureWindowsRuntime,
} from '../scripts/lib/onnxruntime-dylib.mjs'
import { packArchive, unpackArchive } from '../scripts/lib/server-archive.mjs'
import { assertBundledRuntime } from '../src/server/tools/onnx/runtime-guard.mjs'
import { WINDOWS_RUNTIME_FILES } from '../src/server/tools/onnx/windows-runtime-files.mjs'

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

describe('Windows runtime file list', () => {
  it('is the one list the guard and the staged copy both enforce', async () => {
    expect(WINDOWS_RUNTIME_FILES).toEqual(['onnxruntime.dll', 'DirectML.dll', 'dxcompiler.dll'])

    const dir = path.join(await tempDir(), 'win32')

    await fs.mkdir(dir, { recursive: true })

    for (const name of WINDOWS_RUNTIME_FILES) {
      await fs.writeFile(path.join(dir, name), '')
    }

    for (const name of WINDOWS_RUNTIME_FILES) {
      await fs.rm(path.join(dir, name))

      expect(() => {
        assertBundledRuntime({ dir, platform: 'win32' })
      }).toThrow(`The bundled ${name} is missing at ${dir}. Reinstall Unplatform AI.`)

      await fs.writeFile(path.join(dir, name), '')
    }
  })
})

describe('ensureWindowsRuntime', () => {
  it('copies a missing DLL beside a staged binding', async () => {
    const root = await tempDir()
    const binRelative = path.join('bin', 'napi-v6', 'win32', 'x64')
    const packageRoot = path.join(root, 'package')
    const sourceBin = path.join(root, 'source')
    const bin = path.join(packageRoot, binRelative)

    await fs.mkdir(bin, { recursive: true })
    await fs.mkdir(sourceBin, { recursive: true })
    await fs.writeFile(path.join(bin, 'onnxruntime_binding.node'), 'binding')
    await fs.writeFile(path.join(bin, 'onnxruntime.dll'), 'runtime-bytes')

    for (const name of WINDOWS_RUNTIME_FILES) {
      await fs.writeFile(path.join(sourceBin, name), `${name}-bytes`)
    }

    await ensureWindowsRuntime({ packageRoot, binRelative, sourceBin })

    expect(await fs.readFile(path.join(bin, 'DirectML.dll'), 'utf8')).toBe('DirectML.dll-bytes')
    expect(await fs.readFile(path.join(bin, 'dxcompiler.dll'), 'utf8')).toBe('dxcompiler.dll-bytes')
    expect(await fs.readFile(path.join(bin, 'onnxruntime.dll'), 'utf8')).toBe('runtime-bytes')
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
      await fs.writeFile(path.join(bin, 'DirectML.dll'), 'directml-bytes')
      await fs.writeFile(path.join(bin, 'dxcompiler.dll'), 'dxcompiler-bytes')
    }

    await fs.mkdir(sourceBin, { recursive: true })
    await fs.writeFile(path.join(sourceBin, 'onnxruntime_binding.node'), 'binding')
    await fs.writeFile(path.join(sourceBin, 'onnxruntime.dll'), 'runtime-bytes')
    await fs.writeFile(path.join(sourceBin, 'DirectML.dll'), 'directml-bytes')
    await fs.writeFile(path.join(sourceBin, 'dxcompiler.dll'), 'dxcompiler-bytes')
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

/**
 * Writes a traced package with both dylib names as regular files.
 */
async function writeDylibPackage(root: string, binRelative: string): Promise<void> {
  const bin = path.join(root, binRelative)

  await fs.mkdir(bin, { recursive: true })
  await fs.mkdir(path.join(root, 'dist'), { recursive: true })
  await fs.writeFile(path.join(root, 'dist', 'index.js'), '')
  await fs.writeFile(path.join(bin, 'onnxruntime_binding.node'), 'binding')
  await fs.writeFile(path.join(bin, 'libonnxruntime.1.dylib'), 'runtime-bytes')
  await fs.writeFile(path.join(bin, 'libonnxruntime.1.31.1.dylib'), 'runtime-bytes')
}

/**
 * Counts physical libonnxruntime files, so a hard link adds no copy.
 */
async function countPhysicalLibs(dir: string): Promise<number> {
  const seen = new Set<string>()

  async function walk(current: string): Promise<void> {
    for (const entry of await fs.readdir(current, { withFileTypes: true })) {
      const target = path.join(current, entry.name)

      if (entry.isSymbolicLink()) {
        continue
      }

      if (entry.isDirectory()) {
        await walk(target)
        continue
      }

      if (!entry.name.startsWith('libonnxruntime') || !entry.name.endsWith('.dylib')) {
        continue
      }

      const stats = await fs.lstat(target)

      seen.add(`${String(stats.dev)}:${String(stats.ino)}`)
    }
  }

  await walk(dir)

  return seen.size
}

describe('canonicalizeOnnxRuntime on the default platform', () => {
  it('keeps one physical lib and links the traced copy to it', async () => {
    const root = await tempDir()
    const resources = path.join(root, 'resources')
    const binRelative = path.join('bin', 'napi-v6', 'darwin', 'arm64')
    const canonical = path.join(resources, 'node_modules', 'onnxruntime-node')
    const hashed = path.join(resources, '.next', 'node_modules', 'onnxruntime-node-abc123')
    const sourceBin = path.join(root, 'source', 'onnxruntime-node', binRelative)
    const archive = path.join(root, 'server.tar.zst')
    const out = path.join(root, 'out')

    await writeDylibPackage(canonical, binRelative)
    await writeDylibPackage(hashed, binRelative)
    await fs.mkdir(sourceBin, { recursive: true })
    await fs.writeFile(path.join(sourceBin, 'onnxruntime_binding.node'), 'binding')
    await fs.writeFile(path.join(sourceBin, 'libonnxruntime.1.dylib'), 'runtime-bytes')
    await fs.writeFile(path.join(sourceBin, 'libonnxruntime.1.31.1.dylib'), 'runtime-bytes')

    await canonicalizeOnnxRuntime({ resourcesDir: resources, sourceBin, binRelative })

    const canonicalBin = path.join(canonical, binRelative)
    const versioned = await fs.lstat(path.join(canonicalBin, 'libonnxruntime.1.31.1.dylib'))
    const hashedLink = await fs.lstat(hashed)

    if (process.platform === 'win32') {
      const plain = await fs.lstat(path.join(canonicalBin, 'libonnxruntime.1.dylib'))

      const hasSharedFile =
        (versioned.ino === plain.ino && versioned.dev === plain.dev) || versioned.nlink >= 2

      expect(hashedLink.isSymbolicLink()).toBe(false)
      expect(hasSharedFile).toBe(true)
    } else {
      expect(versioned.isSymbolicLink()).toBe(true)
      expect(hashedLink.isSymbolicLink()).toBe(true)
    }

    expect(await countPhysicalLibs(resources)).toBe(1)

    await packArchive(resources, archive)
    await fs.mkdir(out)
    await unpackArchive(archive, out)

    expect(await countPhysicalLibs(out)).toBe(1)
  })
})
