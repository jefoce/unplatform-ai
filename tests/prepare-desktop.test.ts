import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { isKeptSrcPath } from '../scripts/kept-src.mjs'
import { canonicalizeOnnxRuntime } from '../scripts/lib/onnxruntime-dylib.mjs'
import {
  ffmpegCacheDir,
  packArchive,
  RUNTIME_ROOT,
  stageSidecar,
  unpackArchive,
} from '../scripts/prepare-desktop.mjs'

const roots: string[] = []

const tempDir = async (): Promise<string> => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'prepare-desktop-'))

  roots.push(dir)

  return dir
}

/** Stats after checking the sidecar is a file, mode on POSIX only. */
async function statStagedSidecar(target: string) {
  const stats = await fs.stat(target)

  if (process.platform === 'win32') {
    expect(stats.isFile()).toBe(true)
  } else {
    expect(stats.mode & 0o777).toBe(0o755)
  }

  return stats
}

/** Files under `dir`, mapped to their bytes by relative path. */
async function readTree(dir: string, relative = ''): Promise<Map<string, Buffer>> {
  const tree = new Map<string, Buffer>()

  for (const entry of await fs.readdir(path.join(dir, relative), { withFileTypes: true })) {
    const next = relative === '' ? entry.name : `${relative}/${entry.name}`

    if (entry.isDirectory()) {
      for (const [key, value] of await readTree(dir, next)) {
        tree.set(key, value)
      }
    } else {
      tree.set(next, await fs.readFile(path.join(dir, next)))
    }
  }

  return tree
}

afterEach(async () => {
  vi.restoreAllMocks()

  for (const root of roots.splice(0)) {
    await fs.rm(root, { recursive: true, force: true })
  }
})

describe('stageSidecar', () => {
  it('stages through a temp file, signs, then verifies on macOS', async () => {
    const root = await tempDir()
    const source = path.join(root, 'source')
    const target = path.join(root, 'ffmpeg-aarch64-apple-darwin')
    const temp = `${target}.tmp-${process.pid}`

    await fs.writeFile(source, 'binary')
    await fs.writeFile(target, 'poisoned')

    const before = (await fs.stat(target)).ino
    const copyFile = vi.spyOn(fs, 'copyFile')
    const chmod = vi.spyOn(fs, 'chmod')
    const rename = vi.spyOn(fs, 'rename')
    const calls: string[] = []

    const sign = vi.fn(async () => {
      calls.push('sign')
    })

    const verify = vi.fn(async () => {
      calls.push('verify')

      return 'none'
    })

    await stageSidecar({
      source,
      target,
      platform: { name: 'darwin-arm64' },
      sign,
      verify,
    })

    expect(copyFile).toHaveBeenCalledWith(source, temp)

    if (process.platform !== 'win32') {
      expect(chmod).toHaveBeenCalledWith(temp, 0o755)
    }

    expect(rename).toHaveBeenCalledWith(temp, target)
    expect(sign).toHaveBeenCalledWith(target)
    expect(verify).toHaveBeenCalledWith(target)
    expect(calls).toEqual(['sign', 'verify'])
    expect(await fs.readFile(target, 'utf8')).toBe('binary')

    const targetStats = await statStagedSidecar(target)

    expect(targetStats.ino).not.toBe(before)
    await expect(fs.access(temp)).rejects.toThrow()
  })

  it('removes the temp file when a later step fails', async () => {
    const root = await tempDir()
    const source = path.join(root, 'source')
    const target = path.join(root, 'ffmpeg-x86_64-unknown-linux-gnu')
    const temp = `${target}.tmp-${process.pid}`

    await fs.writeFile(source, 'binary')

    const chmod = vi.spyOn(fs, 'chmod').mockRejectedValueOnce(new Error('chmod failed'))

    await expect(
      stageSidecar({
        source,
        target,
        platform: { name: 'linux-x64' },
        sign: vi.fn(),
      }),
    ).rejects.toThrow('chmod failed')

    if (process.platform !== 'win32') {
      expect(chmod).toHaveBeenCalledWith(temp, 0o755)
    }

    await expect(fs.access(temp)).rejects.toThrow()
    await expect(fs.access(target)).rejects.toThrow()
  })

  it('skips the signature outside macOS', async () => {
    const root = await tempDir()
    const source = path.join(root, 'source')
    const target = path.join(root, 'ffmpeg-x86_64-unknown-linux-gnu')

    await fs.writeFile(source, 'binary')

    const sign = vi.fn()
    const verify = vi.fn()

    await stageSidecar({
      source,
      target,
      platform: { name: 'linux-x64' },
      sign,
      verify,
    })

    expect(sign).not.toHaveBeenCalled()
    expect(verify).toHaveBeenCalledWith(target)
    expect(await fs.readFile(target, 'utf8')).toBe('binary')
  })
})

describe('packArchive', () => {
  it('packs a directory into a zstd tar that unpacks to the same files', async () => {
    const root = await tempDir()
    const source = path.join(root, 'source')
    const archive = path.join(root, 'server.tar.zst')
    const out = path.join(root, 'out')

    await fs.mkdir(path.join(source, 'nested'), { recursive: true })
    await fs.writeFile(path.join(source, 'alpha.txt'), 'alpha')
    await fs.writeFile(path.join(source, 'nested', 'bytes.bin'), Buffer.from([0, 1, 2, 255]))

    await packArchive(source, archive)
    await fs.mkdir(out)
    await unpackArchive(archive, out)

    expect(await readTree(out)).toEqual(await readTree(source))
  })
})

/**
 * Writes a traced onnxruntime package with both dylib names as regular files.
 */
async function writeOnnxPackage(root: string, binRelative: string): Promise<void> {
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

interface OnnxCaseParams {
  windows: boolean
}

/**
 * Builds the staged package, canonicalizes it and round-trips the archive.
 */
async function runOnnxCase(params: OnnxCaseParams): Promise<void> {
  const { windows } = params
  const root = await tempDir()
  const resources = path.join(root, 'resources')
  const binRelative = path.join('bin', 'napi-v6', 'darwin', 'arm64')
  const canonical = path.join(resources, 'node_modules', 'onnxruntime-node')
  const hashed = path.join(resources, '.next', 'node_modules', 'onnxruntime-node-abc123')
  const sourceBin = path.join(root, 'source', 'onnxruntime-node', binRelative)
  const archive = path.join(root, 'server.tar.zst')
  const out = path.join(root, 'out')

  await writeOnnxPackage(canonical, binRelative)
  await writeOnnxPackage(hashed, binRelative)
  await fs.mkdir(sourceBin, { recursive: true })
  await fs.writeFile(path.join(sourceBin, 'onnxruntime_binding.node'), 'binding')
  await fs.writeFile(path.join(sourceBin, 'libonnxruntime.1.dylib'), 'runtime-bytes')
  await fs.writeFile(path.join(sourceBin, 'libonnxruntime.1.31.1.dylib'), 'runtime-bytes')

  await canonicalizeOnnxRuntime({ resourcesDir: resources, sourceBin, binRelative, windows })

  const canonicalBin = path.join(canonical, binRelative)
  const plain = await fs.lstat(path.join(canonicalBin, 'libonnxruntime.1.dylib'))
  const versioned = await fs.lstat(path.join(canonicalBin, 'libonnxruntime.1.31.1.dylib'))
  const hashedLink = await fs.lstat(hashed)

  if (windows) {
    const sharesFile =
      (versioned.ino === plain.ino && versioned.dev === plain.dev) || versioned.nlink >= 2

    expect(hashedLink.isSymbolicLink()).toBe(false)
    expect(versioned.isFile()).toBe(true)
    expect(sharesFile).toBe(true)
  } else {
    expect(versioned.isSymbolicLink()).toBe(true)
    expect(hashedLink.isSymbolicLink()).toBe(true)
  }

  expect(await countPhysicalLibs(resources)).toBe(1)

  await packArchive(resources, archive)
  await fs.mkdir(out)
  await unpackArchive(archive, out)

  expect(await countPhysicalLibs(out)).toBe(1)
}

describe('canonicalizeOnnxRuntime', () => {
  it('packs one libonnxruntime and symlinks the traced copy to it', async () => {
    await runOnnxCase({ windows: false })
  })

  it('packs one physical libonnxruntime that every Windows path shares', async () => {
    await runOnnxCase({ windows: true })
  })
})

describe('RUNTIME_ROOT', () => {
  it('keeps the engines directory in the extracted runtime', () => {
    expect(RUNTIME_ROOT.has('engines')).toBe(true)
  })
})

describe('isKeptSrcPath', () => {
  it('keeps every engine worker and its sibling modules', () => {
    expect(isKeptSrcPath('src/server/tools/upscale/session-worker.mjs')).toBe(true)
    expect(isKeptSrcPath('src/server/tools/matting/preprocess.mjs')).toBe(true)
    expect(isKeptSrcPath('src/server/tools/onnx/session.mjs')).toBe(true)
    expect(isKeptSrcPath('src/server/tools/onnx/tensors.mjs')).toBe(true)
  })

  it('drops source files and unrelated trees', () => {
    expect(isKeptSrcPath('src/server/tools/upscale/realesr.ts')).toBe(false)
    expect(isKeptSrcPath('src/server/boot.ts')).toBe(false)
    expect(isKeptSrcPath('docs/DEVELOPMENT.md')).toBe(false)
  })
})

describe('ffmpegCacheDir', () => {
  it('changes the cache path when a profile line changes', async () => {
    const root = await tempDir()
    const profileFile = path.join(root, 'profile-minimal.txt')
    const versionsFile = path.join(root, 'versions.env')

    await fs.writeFile(versionsFile, 'FFMPEG_VERSION=8.0.1\n')
    await fs.writeFile(profileFile, '--disable-everything\n--enable-gpl\n')

    const params = {
      cacheRoot: root,
      version: '8.0.1',
      profile: 'minimal',
      triple: 'x86_64-unknown-linux-gnu',
      profileFile,
      versionsFile,
    }

    const before = await ffmpegCacheDir(params)

    await fs.writeFile(profileFile, '--disable-everything\n--enable-gpl\n--enable-libx264\n')

    const after = await ffmpegCacheDir(params)

    expect(path.basename(path.dirname(after))).toMatch(/^8\.0\.1-minimal-[0-9a-f]{12}$/)
    expect(after).not.toBe(before)
  })
})
