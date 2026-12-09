import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { targetFromArgs } from '../scripts/bundle-paths.mjs'
import { packArchive } from '../scripts/lib/server-archive.mjs'
import {
  appDropped,
  collect,
  formatMiB,
  main,
  missingOnnxRuntime,
  overBudget,
  topNodeModules,
} from '../scripts/size-report.mjs'

const roots: string[] = []

const tempDir = (): string => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'size-report-'))

  roots.push(dir)

  return dir
}

afterEach(() => {
  vi.restoreAllMocks()

  for (const root of roots.splice(0)) {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

/** Minimal bundle tree for one layout. */
function writeBundle(bundle: string, offset: number): void {
  const app = path.join(bundle, 'macos', 'Test.app')
  const macos = path.join(app, 'Contents', 'MacOS')
  const resources = path.join(app, 'Contents', 'Resources')

  fs.mkdirSync(macos, { recursive: true })
  fs.mkdirSync(resources, { recursive: true })
  fs.writeFileSync(path.join(macos, 'unplatform-ai-server'), Buffer.alloc(10 + offset))
  fs.writeFileSync(path.join(macos, 'unplatform-ai'), Buffer.alloc(20 + offset))
  fs.writeFileSync(path.join(macos, 'unplatform-ai-ffmpeg'), Buffer.alloc(30 + offset))
  fs.writeFileSync(path.join(resources, 'server.tar.zst'), Buffer.alloc(5 + offset))
  fs.writeFileSync(path.join(resources, 'server.build-id'), Buffer.alloc(1))
  fs.writeFileSync(path.join(bundle, 'macos', 'Test.app.tar.gz'), Buffer.alloc(7 + offset))
  fs.mkdirSync(path.join(bundle, 'dmg'), { recursive: true })
  fs.writeFileSync(path.join(bundle, 'dmg', 'Test.dmg'), Buffer.alloc(9 + offset))
}

/**
 * Bundle whose Resources hold only a real packed server archive.
 */
async function writeArchiveBundle(bundle: string, entries: Record<string, number>): Promise<void> {
  writeBundle(bundle, 0)
  const resources = path.join(bundle, 'macos', 'Test.app', 'Contents', 'Resources')
  const stage = tempDir()

  fs.writeFileSync(path.join(stage, 'server.js'), Buffer.alloc(40))

  for (const [name, size] of Object.entries(entries)) {
    const file = path.join(stage, name)

    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, Buffer.alloc(size))
  }

  await packArchive(stage, path.join(resources, 'server.tar.zst'))
}

describe('size-report', () => {
  it('reads the target from the flag or the Tauri env', () => {
    expect(targetFromArgs(['--target', 'aarch64-apple-darwin'], {})).toBe('aarch64-apple-darwin')
    expect(targetFromArgs(['--target=x86_64-apple-darwin'], {})).toBe('x86_64-apple-darwin')

    expect(targetFromArgs([], { TAURI_ENV_TARGET_TRIPLE: 'x86_64-unknown-linux-gnu' })).toBe(
      'x86_64-unknown-linux-gnu',
    )

    expect(targetFromArgs([], {})).toBeUndefined()
  })

  it('skips on a non-macOS host', async () => {
    vi.spyOn(process, 'platform', 'get').mockReturnValue('linux')
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})

    await main()

    expect(log).toHaveBeenCalledWith('[size-report] macOS only, skipped')
  })

  it('collects the default layout and the install total', async () => {
    const root = tempDir()
    const bundle = path.join(root, 'src-tauri', 'target', 'release', 'bundle')
    const runtime = path.join(root, 'runtime', '0.4.0')

    fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ version: '0.4.0' }))
    writeBundle(bundle, 0)
    fs.mkdirSync(runtime, { recursive: true })
    fs.writeFileSync(path.join(runtime, 'server.js'), Buffer.alloc(40))

    const report = await collect({ root, runtimeDir: runtime, env: {} })

    expect(report.parts.serverBinary).toBe(10)
    expect(report.parts.shell).toBe(20)
    expect(report.parts.ffmpeg).toBe(30)
    expect(report.parts.serverResources).toBe(5)
    expect(report.parts.appTotal).toBe(66)
    expect(report.parts.runtimeTotal).toBe(40)
    expect(report.parts.installTotal).toBe(106)
    expect(report.parts.dmg).toBe(9)
    expect(report.parts.appTarGz).toBe(7)
  })

  it('collects a target layout', async () => {
    const root = tempDir()
    const target = 'x86_64-apple-darwin'
    const bundle = path.join(root, 'src-tauri', 'target', target, 'release', 'bundle')

    fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ version: '0.4.0' }))
    writeBundle(bundle, 100)
    vi.spyOn(console, 'error').mockImplementation(() => {})

    const runtime = path.join(root, 'runtime')
    const report = await collect({ root, target, runtimeDir: runtime, env: {} })

    expect(report.app).toBe(path.relative(root, path.join(bundle, 'macos', 'Test.app')))
    expect(report.parts.serverBinary).toBe(110)
    expect(report.parts.shell).toBe(120)
    expect(report.parts.ffmpeg).toBe(130)
    expect(report.parts.serverResources).toBe(105)
    expect(report.parts.appTotal).toBe(466)
    expect(report.parts.runtimeTotal).toBe(0)
    expect(report.parts.installTotal).toBe(466)
    expect(report.parts.dmg).toBe(109)
    expect(report.parts.appTarGz).toBe(107)
  })

  it('formats bytes as MiB', () => {
    expect(formatMiB(1024 * 1024)).toBe('1.0 MiB')
    expect(formatMiB(1536 * 1024)).toBe('1.5 MiB')
  })

  it('fails only above baseline plus five percent', () => {
    expect(overBudget(105, 100)).toBe(false)
    expect(overBudget(106, 100)).toBe(true)
  })

  it('expands scopes and the pnpm store', async () => {
    const root = tempDir()
    const modules = path.join(root, 'node_modules')

    const write = (name: string, size: number): void => {
      fs.mkdirSync(path.dirname(path.join(modules, name)), { recursive: true })
      fs.writeFileSync(path.join(modules, name), Buffer.alloc(size))
    }

    write('next/index.js', 30)
    write('@img/sharp-libvips/index.js', 20)
    write('.pnpm/sharp@1/node_modules/sharp/index.js', 10)

    const entries = await topNodeModules(modules, 3)

    expect(
      entries.map((entry) => {
        return entry.name
      }),
    ).toEqual(['next', '@img/sharp-libvips', '.pnpm/sharp@1'])
  })
})

describe('size guards', () => {
  it('flags a staged runtime without onnxruntime-node', () => {
    expect(missingOnnxRuntime({ runtimeTotal: 40, onnxRuntime: 0 })).toBe(true)
    expect(missingOnnxRuntime({ runtimeTotal: 40, onnxRuntime: 10 })).toBe(false)
    expect(missingOnnxRuntime({ runtimeTotal: 0, onnxRuntime: 0 })).toBe(false)
  })

  it('flags an app total more than ten percent below the baseline', () => {
    expect(appDropped(89, 100)).toBe(true)
    expect(appDropped(90, 100)).toBe(false)
    expect(appDropped(110, 100)).toBe(false)
  })
})

describe('archive-only layout', () => {
  it('measures onnxruntime from the packed server', async () => {
    const root = tempDir()
    const bundle = path.join(root, 'src-tauri', 'target', 'release', 'bundle')

    fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ version: '0.4.0' }))

    await writeArchiveBundle(bundle, {
      'node_modules/onnxruntime-node/package.json': 8,
      'node_modules/onnxruntime-node/bin/napi-v6/darwin/arm64/libonnxruntime.1.dylib': 64,
    })

    const report = await collect({ root, runtimeDir: path.join(root, 'absent'), env: {} })

    expect(report.inspectError).toBeNull()
    expect(report.parts.onnxRuntime).toBe(72)
    expect(report.top[0]?.name).toBe('onnxruntime-node')
    expect(missingOnnxRuntime(report.parts)).toBe(false)
  })

  it('finds no package when the archive really lacks it', async () => {
    const root = tempDir()
    const bundle = path.join(root, 'src-tauri', 'target', 'release', 'bundle')

    fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ version: '0.4.0' }))

    await writeArchiveBundle(bundle, { 'node_modules/next/index.js': 10 })

    const report = await collect({ root, runtimeDir: path.join(root, 'absent'), env: {} })

    expect(report.inspectError).toBeNull()
    expect(report.parts.onnxRuntime).toBe(0)
    expect(report.parts.runtimeTotal).toBeGreaterThan(0)
    expect(missingOnnxRuntime(report.parts)).toBe(true)

    expect(
      report.top.map((entry: { name: string }) => {
        return entry.name
      }),
    ).not.toContain('onnxruntime-node')
  })

  it('reports an unreadable archive distinctly', async () => {
    const root = tempDir()
    const bundle = path.join(root, 'src-tauri', 'target', 'release', 'bundle')

    fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ version: '0.4.0' }))
    writeBundle(bundle, 0)
    vi.spyOn(console, 'error').mockImplementation(() => {})

    const report = await collect({ root, runtimeDir: path.join(root, 'absent'), env: {} })

    expect(report.inspectError).toContain("couldn't inspect server.tar.zst")
    expect(report.parts.onnxRuntime).toBe(0)
  })
})

describe('runtime size', () => {
  it('counts the engines directory in the runtime total', async () => {
    const root = tempDir()
    const runtime = path.join(root, 'runtime', '0.4.0')

    fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ version: '0.4.0' }))
    writeBundle(path.join(root, 'src-tauri', 'target', 'release', 'bundle'), 0)
    fs.mkdirSync(path.join(runtime, 'engines', 'upscale'), { recursive: true })
    fs.writeFileSync(path.join(runtime, 'server.js'), Buffer.alloc(40))

    fs.writeFileSync(
      path.join(runtime, 'engines', 'upscale', 'session-worker.mjs'),
      Buffer.alloc(12),
    )

    const report = await collect({ root, runtimeDir: runtime, env: {} })

    expect(report.parts.runtimeTotal).toBe(52)
  })
})
