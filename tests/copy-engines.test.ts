import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { copyEngines } from '../scripts/copy-engines.mjs'

const roots: string[] = []

async function tempRoot(): Promise<string> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'copy-engines-'))

  roots.push(root)

  return root
}

afterEach(async () => {
  for (const root of roots.splice(0)) {
    await fs.rm(root, { recursive: true, force: true })
  }
})

interface FakeEngineFixture {
  root: string
  standalone: string
}

async function writeManifest(dir: string, manifest: Record<string, unknown>): Promise<void> {
  await fs.mkdir(dir, { recursive: true })
  await fs.writeFile(path.join(dir, 'package.json'), JSON.stringify(manifest))
}

async function fakeEngineFixture(): Promise<FakeEngineFixture> {
  const root = await tempRoot()
  const standalone = path.join(root, '.next', 'standalone')
  const tools = path.join(root, 'src', 'server', 'tools')
  const modules = path.join(root, 'node_modules')
  const targetNative = `fake-pkg-${process.platform}-${process.arch}`

  await fs.mkdir(path.join(tools, 'upscale'), { recursive: true })
  await fs.mkdir(standalone, { recursive: true })
  await fs.writeFile(path.join(standalone, 'server.js'), '')
  await fs.writeFile(path.join(tools, 'upscale', 'session-worker.mjs'), "import 'fake-pkg'\n")

  const pkg = path.join(modules, 'fake-pkg')

  await fs.mkdir(path.join(pkg, 'dist'), { recursive: true })
  await fs.writeFile(path.join(pkg, 'dist', 'index.js'), 'package')

  await writeManifest(pkg, {
    name: 'fake-pkg',
    dependencies: { 'fake-dep': '1.0.0' },
    optionalDependencies: { [targetNative]: '1.0.0', 'fake-pkg-aix-ppc64': '1.0.0' },
  })

  const targetBin = path.join(pkg, 'bin', 'napi-v9', process.platform, process.arch, 'libfake')
  const otherBin = path.join(pkg, 'bin', 'napi-v9', 'aix', 'ppc64', 'libfake')

  await fs.mkdir(path.dirname(targetBin), { recursive: true })
  await fs.mkdir(path.dirname(otherBin), { recursive: true })
  await fs.writeFile(targetBin, 'target')
  await fs.writeFile(otherBin, 'other')

  const dep = path.join(modules, 'fake-dep')

  await fs.mkdir(dep, { recursive: true })
  await fs.writeFile(path.join(dep, 'index.js'), 'dependency')
  await writeManifest(dep, { name: 'fake-dep', version: '1.0.0' })

  const native = path.join(modules, targetNative)
  const otherNative = path.join(modules, 'fake-pkg-aix-ppc64')

  await fs.mkdir(native, { recursive: true })
  await fs.mkdir(otherNative, { recursive: true })
  await fs.writeFile(path.join(native, 'index.js'), 'native')
  await fs.writeFile(path.join(otherNative, 'index.js'), 'other native')
  await writeManifest(native, { name: targetNative, version: '1.0.0' })
  await writeManifest(otherNative, { name: 'fake-pkg-aix-ppc64', version: '1.0.0' })

  return { root, standalone }
}

describe('copyEngines', () => {
  it('copies worker modules under engines and skips source files', async () => {
    const root = await tempRoot()
    const standalone = path.join(root, '.next/standalone')
    const tools = path.join(root, 'src/server/tools')

    await fs.mkdir(standalone, { recursive: true })
    await fs.writeFile(path.join(standalone, 'server.js'), '')
    await fs.mkdir(path.join(tools, 'upscale'), { recursive: true })
    await fs.mkdir(path.join(tools, 'onnx'), { recursive: true })
    await fs.writeFile(path.join(tools, 'upscale/session-worker.mjs'), 'worker')
    await fs.writeFile(path.join(tools, 'upscale/session.ts'), 'source')
    await fs.writeFile(path.join(tools, 'onnx/worker-core.mjs'), 'core')

    const count = await copyEngines(root)

    expect(count).toBe(2)

    await expect(
      fs.readFile(path.join(standalone, 'engines/upscale/session-worker.mjs'), 'utf8'),
    ).resolves.toBe('worker')

    await expect(
      fs.readFile(path.join(standalone, 'engines/onnx/worker-core.mjs'), 'utf8'),
    ).resolves.toBe('core')

    await expect(fs.access(path.join(standalone, 'engines/upscale/session.ts'))).rejects.toThrow()
  })

  it('copies every bare engine package and its runtime dependencies', async () => {
    const { root, standalone } = await fakeEngineFixture()

    await copyEngines(root)

    const read = (relative: string): Promise<string> => {
      return fs.readFile(path.join(standalone, relative), 'utf8')
    }

    await expect(read('node_modules/fake-pkg/dist/index.js')).resolves.toBe('package')
    await expect(read('node_modules/fake-dep/index.js')).resolves.toBe('dependency')

    await expect(
      read(`node_modules/fake-pkg/bin/napi-v9/${process.platform}/${process.arch}/libfake`),
    ).resolves.toBe('target')

    await expect(
      read(`node_modules/fake-pkg-${process.platform}-${process.arch}/index.js`),
    ).resolves.toBe('native')

    await expect(
      fs.access(path.join(standalone, 'node_modules/fake-pkg/bin/napi-v9/aix')),
    ).rejects.toThrow()

    await expect(
      fs.access(path.join(standalone, 'node_modules/fake-pkg-aix-ppc64')),
    ).rejects.toThrow()
  })

  it('fails without a standalone build', async () => {
    const root = await tempRoot()

    await expect(copyEngines(root)).rejects.toThrow('Run next build first')
  })
})
