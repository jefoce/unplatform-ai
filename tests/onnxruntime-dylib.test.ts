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
  it('symlinks an identical versioned copy on a darwin target', async () => {
    const dir = await tempDir()
    const plain = path.join(dir, 'libonnxruntime.1.dylib')
    const versioned = path.join(dir, 'libonnxruntime.1.31.1.dylib')

    await fs.writeFile(plain, 'runtime-bytes')
    await fs.writeFile(versioned, 'runtime-bytes')

    await collapseVersionedDylib(dir, { platform: 'darwin', arch: 'arm64' })

    const stat = await fs.lstat(versioned)

    expect(stat.isSymbolicLink()).toBe(true)
    expect(await fs.readlink(versioned)).toBe('libonnxruntime.1.dylib')
    expect(await fs.readFile(versioned, 'utf8')).toBe('runtime-bytes')
  })

  it('hard links on a win32 target whatever the host', async () => {
    const dir = await tempDir()
    const versioned = path.join(dir, 'libonnxruntime.1.31.1.dylib')

    await fs.writeFile(path.join(dir, 'libonnxruntime.1.dylib'), 'runtime-bytes')
    await fs.writeFile(versioned, 'runtime-bytes')

    await collapseVersionedDylib(dir, { platform: 'win32', arch: 'x64' })

    const stat = await fs.lstat(versioned)

    expect(stat.isSymbolicLink()).toBe(false)
    expect(stat.nlink).toBeGreaterThanOrEqual(2)
    expect(await fs.readFile(versioned, 'utf8')).toBe('runtime-bytes')
  })

  it('leaves copies alone when their sizes differ', async () => {
    const dir = await tempDir()
    const versioned = path.join(dir, 'libonnxruntime.1.31.1.dylib')

    await fs.writeFile(path.join(dir, 'libonnxruntime.1.dylib'), 'short')
    await fs.writeFile(versioned, 'a different length')

    await collapseVersionedDylib(dir, { platform: 'darwin', arch: 'arm64' })

    const stat = await fs.lstat(versioned)

    expect(stat.isSymbolicLink()).toBe(false)
  })
})

describe('Windows runtime file list', () => {
  it('is the one list the guard and the staged copy both enforce', async () => {
    const dir = path.join(await tempDir(), 'win32')

    await fs.mkdir(dir, { recursive: true })

    for (const name of WINDOWS_RUNTIME_FILES) {
      await fs.writeFile(path.join(dir, name), '')
    }

    expect(() => {
      assertBundledRuntime({ dir, platform: 'win32' })
    }).not.toThrow()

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

    await ensureWindowsRuntime({
      packageRoot,
      binRelative,
      sourceBin,
      target: { platform: 'win32', arch: 'x64' },
    })

    expect(await fs.readFile(path.join(bin, 'DirectML.dll'), 'utf8')).toBe('DirectML.dll-bytes')
    expect(await fs.readFile(path.join(bin, 'dxcompiler.dll'), 'utf8')).toBe('dxcompiler.dll-bytes')
    expect(await fs.readFile(path.join(bin, 'onnxruntime.dll'), 'utf8')).toBe('runtime-bytes')
  })
})

describe('canonicalizeOnnxRuntime on a win32 target', () => {
  it('hard links the traced copy and copies every DLL beside each binding', async () => {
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
      target: { platform: 'win32', arch: 'x64' },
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

    for (const name of WINDOWS_RUNTIME_FILES) {
      expect(await fs.readFile(path.join(canonicalBin, name), 'utf8')).not.toBe('')
      expect(await fs.readFile(path.join(hashedBin, name), 'utf8')).not.toBe('')
    }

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

/**
 * Stages a darwin-shaped binding for the target and asserts the non-Windows
 * layout: the versioned name and the traced copy are symlinks to one file.
 * The host platform override applies only to the layout assertions, not the tar spawn.
 */
async function expectSymlinkedTarget(platform: string, hostPlatform: string): Promise<void> {
  const arch = platform === 'darwin' ? 'arm64' : 'x64'
  const root = await tempDir()
  const resources = path.join(root, 'resources')
  const binRelative = path.join('bin', 'napi-v6', platform, arch)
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

  const original = Object.getOwnPropertyDescriptor(process, 'platform')

  if (!original) {
    throw new Error('process.platform has no descriptor')
  }

  Object.defineProperty(process, 'platform', { value: hostPlatform, configurable: true })

  try {
    await canonicalizeOnnxRuntime({
      resourcesDir: resources,
      sourceBin,
      binRelative,
      target: { platform, arch },
    })

    const canonicalBin = path.join(canonical, binRelative)
    const versioned = await fs.lstat(path.join(canonicalBin, 'libonnxruntime.1.31.1.dylib'))

    expect(versioned.isSymbolicLink()).toBe(true)
    expect((await fs.lstat(hashed)).isSymbolicLink()).toBe(true)
    expect(await countPhysicalLibs(resources)).toBe(1)
  } finally {
    Object.defineProperty(process, 'platform', original)
  }

  await packArchive(resources, archive)
  await fs.mkdir(out)
  await unpackArchive(archive, out)

  expect(await countPhysicalLibs(out)).toBe(1)
}

describe('canonicalizeOnnxRuntime by target', () => {
  it('symlinks the traced copy on a darwin target', async () => {
    await expectSymlinkedTarget('darwin', process.platform)
  })

  it('symlinks the traced copy on a linux target', async () => {
    await expectSymlinkedTarget('linux', process.platform)
  })

  it('keeps the darwin layout when the host is win32', async () => {
    await expectSymlinkedTarget('darwin', 'win32')
  })
})
