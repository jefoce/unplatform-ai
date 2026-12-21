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

  it('replaces a partial traced package tree with the full package', async () => {
    const { root, standalone } = await fakeEngineFixture()
    const partial = path.join(standalone, 'node_modules', 'fake-pkg')

    await fs.mkdir(partial, { recursive: true })
    await writeManifest(partial, { name: 'fake-pkg', version: '1.0.0' })

    await copyEngines(root)

    const read = (relative: string): Promise<string> => {
      return fs.readFile(path.join(standalone, relative), 'utf8')
    }

    await expect(read('node_modules/fake-pkg/dist/index.js')).resolves.toBe('package')

    await expect(
      read(`node_modules/fake-pkg/bin/napi-v9/${process.platform}/${process.arch}/libfake`),
    ).resolves.toBe('target')

    await expect(
      fs.access(path.join(standalone, 'node_modules/fake-pkg/bin/napi-v9/aix')),
    ).rejects.toThrow()
  })

  it('fails without a standalone build', async () => {
    const root = await tempRoot()

    await expect(copyEngines(root)).rejects.toThrow('Run next build first')
  })
})

interface EngineTarget {
  platform: 'darwin' | 'linux' | 'win32'
  arch: 'x64' | 'arm64'
  libc: 'glibc' | 'musl' | null
}

interface PackageFixture {
  root: string
  standalone: string
}

const LINUX_GNU: EngineTarget = { platform: 'linux', arch: 'x64', libc: 'glibc' }
const DARWIN_ARM64: EngineTarget = { platform: 'darwin', arch: 'arm64', libc: null }
const WIN32_X64: EngineTarget = { platform: 'win32', arch: 'x64', libc: null }
const LINUX_MUSL_ARM64: EngineTarget = { platform: 'linux', arch: 'arm64', libc: 'musl' }

async function writeIndexPackage(params: {
  root: string
  name: string
  manifest?: Record<string, unknown>
}): Promise<void> {
  const dir = path.join(params.root, 'node_modules', params.name)

  await fs.mkdir(dir, { recursive: true })
  await fs.writeFile(path.join(dir, 'index.js'), params.name)
  await writeManifest(dir, { name: params.name, version: '1.0.0', ...params.manifest })
}

async function sharpPackagesFixture(params: {
  install: string[]
  optionals: string[]
}): Promise<PackageFixture> {
  const root = await tempRoot()
  const standalone = path.join(root, '.next', 'standalone')
  const tools = path.join(root, 'src', 'server', 'tools')

  await fs.mkdir(path.join(tools, 'upscale'), { recursive: true })
  await fs.mkdir(standalone, { recursive: true })
  await fs.writeFile(path.join(standalone, 'server.js'), '')
  await fs.writeFile(path.join(tools, 'upscale', 'session-worker.mjs'), "import 'sharp'\n")

  const optionalDependencies: Record<string, string> = {}

  for (const name of params.optionals) {
    optionalDependencies[name] = '1.0.0'
  }

  await writeIndexPackage({ root, name: 'sharp', manifest: { optionalDependencies } })

  for (const name of params.install) {
    await writeIndexPackage({ root, name })
  }

  return { root, standalone }
}

const SHARP_OPTIONALS = [
  '@img/sharp-darwin-arm64',
  '@img/sharp-linux-x64',
  '@img/sharp-linuxmusl-arm64',
  '@img/sharp-win32-x64',
]

describe('copyEngines target matching', () => {
  it('copies the glibc package and skips the musl variant pnpm did not install', async () => {
    const { root, standalone } = await sharpPackagesFixture({
      install: ['@img/sharp-linux-x64'],
      optionals: ['@img/sharp-linux-x64', '@img/sharp-linuxmusl-x64'],
    })

    await copyEngines(root, LINUX_GNU)

    const modules = path.join(standalone, 'node_modules', '@img')

    await expect(fs.access(path.join(modules, 'sharp-linux-x64'))).resolves.toBeUndefined()
    await expect(fs.access(path.join(modules, 'sharp-linuxmusl-x64'))).rejects.toThrow()
  })

  it('fails naming the target when the target package is missing', async () => {
    const { root } = await sharpPackagesFixture({
      install: [],
      optionals: ['@img/sharp-linux-x64', '@img/sharp-linuxmusl-x64'],
    })

    await expect(copyEngines(root, LINUX_GNU)).rejects.toThrow('linux-x64-gnu')
  })

  it('resolves a dependency nested under its requiring package', async () => {
    const root = await tempRoot()
    const standalone = path.join(root, '.next', 'standalone')
    const tools = path.join(root, 'src', 'server', 'tools')
    const parent = path.join(root, 'node_modules', 'shell-parent')
    const nested = path.join(parent, 'node_modules', 'shell-nested')

    await fs.mkdir(path.join(tools, 'upscale'), { recursive: true })
    await fs.mkdir(standalone, { recursive: true })
    await fs.writeFile(path.join(standalone, 'server.js'), '')
    await fs.writeFile(path.join(tools, 'upscale', 'session-worker.mjs'), "import 'shell-parent'\n")

    await fs.mkdir(nested, { recursive: true })
    await fs.writeFile(path.join(nested, 'index.js'), 'nested')
    await writeManifest(nested, { name: 'shell-nested', version: '1.0.0' })

    await writeManifest(parent, {
      name: 'shell-parent',
      version: '1.0.0',
      dependencies: { 'shell-nested': '1.0.0' },
    })

    await copyEngines(root, DARWIN_ARM64)

    await expect(
      fs.readFile(path.join(standalone, 'node_modules', 'shell-nested', 'index.js'), 'utf8'),
    ).resolves.toBe('nested')
  })

  const cases: { label: string; target: EngineTarget; installed: string }[] = [
    { label: 'darwin arm64', target: DARWIN_ARM64, installed: '@img/sharp-darwin-arm64' },
    { label: 'win32 x64', target: WIN32_X64, installed: '@img/sharp-win32-x64' },
    {
      label: 'linux arm64 musl',
      target: LINUX_MUSL_ARM64,
      installed: '@img/sharp-linuxmusl-arm64',
    },
  ]

  it.each(cases)('copies only the $label package', async ({ target, installed }) => {
    const { root, standalone } = await sharpPackagesFixture({
      install: [installed],
      optionals: SHARP_OPTIONALS,
    })

    await copyEngines(root, target)

    const modules = path.join(standalone, 'node_modules', '@img')

    await expect(
      fs.access(path.join(modules, installed.slice('@img/'.length))),
    ).resolves.toBeUndefined()

    for (const name of SHARP_OPTIONALS.filter((entry) => {
      return entry !== installed
    })) {
      await expect(fs.access(path.join(modules, name.slice('@img/'.length)))).rejects.toThrow()
    }
  })
})
