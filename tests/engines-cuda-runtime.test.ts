import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import {
  CUDA_PROVIDER_FILES,
  type EnginePack,
  ONNXRUNTIME_VERSION,
} from '@/core/engines/engine-pack'
import type * as RuntimeModule from '@/server/engines/cuda-runtime'
import type * as PlanModule from '@/server/engines/cuda-runtime-plan'
import type * as PacksModule from '@/server/engines/packs'

const ROOT = path.join(os.tmpdir(), `engines-runtime-${process.pid}-${Date.now()}`)
const CUDA_FILE = CUDA_PROVIDER_FILES[0]
const SHARED_FILE = CUDA_PROVIDER_FILES[1]

let packs: typeof PacksModule
let runtime: typeof RuntimeModule
let plan: typeof PlanModule
let appPackageRoot: string
let commonPackageRoot: string
let pack: EnginePack

async function writeFile(file: string, body: string): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true })
  await fs.writeFile(file, body)
}

function makePack(): EnginePack {
  return {
    id: 'onnxruntime-cuda',
    name: 'NVIDIA CUDA runtime',
    platforms: ['linux-x64'],
    version: ONNXRUNTIME_VERSION,
    provider: 'cuda',
    license: 'MIT',
    archiveUrl: 'https://github.com/test/onnxruntime/releases/download/v1.31.1/cuda.tgz',
    archiveBytes: 10,
    archiveSha256: 'a'.repeat(64),
    files: [...CUDA_PROVIDER_FILES],
  }
}

async function installFakePack(target: EnginePack): Promise<string> {
  const dir = packs.packDir(target)

  await fs.mkdir(dir, { recursive: true })
  await writeFile(path.join(dir, CUDA_FILE), 'cuda-provider')
  await writeFile(path.join(dir, SHARED_FILE), 'shared-provider')
  await packs.writePackMarker({ pack: target, dir })

  return dir
}

beforeAll(async () => {
  process.env.STORAGE_ROOT = ROOT
  await fs.mkdir(ROOT, { recursive: true })
  appPackageRoot = path.join(ROOT, 'fake-app')
  commonPackageRoot = path.join(ROOT, 'fake-common')

  await writeFile(
    path.join(appPackageRoot, 'package.json'),
    JSON.stringify({
      name: 'onnxruntime-node',
      version: ONNXRUNTIME_VERSION,
      main: 'dist/index.js',
    }),
  )

  await writeFile(path.join(appPackageRoot, 'dist', 'index.js'), 'module.exports = {}')
  await writeFile(path.join(appPackageRoot, 'lib', 'backend.js'), 'module.exports = {}')
  await writeFile(path.join(appPackageRoot, 'script', 'install.js'), 'not copied')

  await writeFile(
    path.join(appPackageRoot, 'bin', 'napi-v6', 'linux', 'x64', 'onnxruntime_binding.node'),
    'binding',
  )

  await writeFile(
    path.join(appPackageRoot, 'bin', 'napi-v6', 'linux', 'x64', 'libonnxruntime.so.1'),
    'runtime-lib',
  )

  await writeFile(
    path.join(commonPackageRoot, 'package.json'),
    JSON.stringify({ name: 'onnxruntime-common', version: ONNXRUNTIME_VERSION }),
  )

  await writeFile(path.join(commonPackageRoot, 'dist', 'cjs', 'index.js'), 'common-cjs')
  await writeFile(path.join(commonPackageRoot, 'lib', 'tensor.ts'), 'common-source')

  packs = await import('@/server/engines/packs')
  runtime = await import('@/server/engines/cuda-runtime')
  plan = await import('@/server/engines/cuda-runtime-plan')
})

beforeEach(async () => {
  pack = makePack()
  await fs.rm(path.join(ROOT, 'engines'), { recursive: true, force: true })
  await fs.rm(path.join(ROOT, 'runtime'), { recursive: true, force: true })
})

afterAll(async () => {
  await fs.rm(ROOT, { recursive: true, force: true })
})

describe('CUDA runtime overlay', () => {
  it('plans the overlay paths for the shipped runtime version', () => {
    const packDir = packs.packDir(pack)

    const runtimePlan = plan.planCudaRuntime({
      storageRoot: ROOT,
      version: pack.version,
      platform: 'linux',
      arch: 'x64',
      appPackageRoot,
      commonPackageRoot,
      packDir,
      providerFiles: pack.files,
    })

    expect(runtimePlan.root).toBe(path.join(ROOT, 'runtime', 'onnxruntime', pack.version))
    expect(runtimePlan.indexJs).toBe(path.join(runtimePlan.root, 'dist', 'index.js'))
    expect(runtimePlan.markerPath).toBe(path.join(runtimePlan.root, '.runtime.json'))
    expect(runtimePlan.binDir).toBe(path.join(runtimePlan.root, 'bin', 'napi-v6', 'linux', 'x64'))

    expect(runtimePlan.commonDir).toBe(
      path.join(runtimePlan.root, 'node_modules', 'onnxruntime-common'),
    )

    expect(runtimePlan.appBinDir).toBe(path.join(appPackageRoot, 'bin', 'napi-v6', 'linux', 'x64'))
    expect(runtimePlan.providerFiles).toEqual([CUDA_FILE, SHARED_FILE])
  })

  it.each([
    { platform: 'darwin', arch: 'arm64' },
    { platform: 'win32', arch: 'x64' },
    { platform: 'linux', arch: 'arm64' },
  ])('rejects the CUDA runtime on $platform $arch', async ({ platform, arch }) => {
    await expect(runtime.ensureCudaRuntime({ pack, platform, arch })).rejects.toThrow(
      'CUDA runtime is only built for linux-x64',
    )
  })
})

describe('CUDA runtime overlay files', () => {
  it('copies the JS parts and app native files and symlinks the pack providers', async () => {
    const packDir = await installFakePack(pack)

    const handle = await runtime.ensureCudaRuntime({
      pack,
      storageRoot: ROOT,
      appPackageRoot,
      commonPackageRoot,
      platform: 'linux',
      arch: 'x64',
    })

    expect(handle.root).toBe(path.join(ROOT, 'runtime', 'onnxruntime', pack.version))

    expect(await fs.readFile(path.join(handle.root, 'dist', 'index.js'), 'utf8')).toBe(
      'module.exports = {}',
    )

    expect(await fs.readFile(path.join(handle.root, 'lib', 'backend.js'), 'utf8')).toBe(
      'module.exports = {}',
    )

    await expect(fs.stat(path.join(handle.root, 'script'))).rejects.toMatchObject({
      code: 'ENOENT',
    })

    expect(
      await fs.readFile(
        path.join(handle.root, 'node_modules', 'onnxruntime-common', 'dist', 'cjs', 'index.js'),
        'utf8',
      ),
    ).toBe('common-cjs')

    const binDir = path.join(handle.root, 'bin', 'napi-v6', 'linux', 'x64')

    expect(await fs.readFile(path.join(binDir, 'onnxruntime_binding.node'), 'utf8')).toBe('binding')
    expect(await fs.readFile(path.join(binDir, 'libonnxruntime.so.1'), 'utf8')).toBe('runtime-lib')

    const cudaLink = path.join(binDir, CUDA_FILE)

    expect((await fs.lstat(cudaLink)).isSymbolicLink()).toBe(true)
    expect(await fs.readlink(cudaLink)).toBe(path.join(packDir, CUDA_FILE))
    expect(await fs.readFile(cudaLink, 'utf8')).toBe('cuda-provider')
    expect((await fs.lstat(path.join(binDir, SHARED_FILE))).isSymbolicLink()).toBe(true)
  })

  it('writes the runtime marker and keeps the app package read only', async () => {
    await installFakePack(pack)
    const appBefore = (await fs.readdir(appPackageRoot)).sort()

    const handle = await runtime.ensureCudaRuntime({
      pack,
      storageRoot: ROOT,
      appPackageRoot,
      commonPackageRoot,
      platform: 'linux',
      arch: 'x64',
    })

    const marker = JSON.parse(
      await fs.readFile(path.join(handle.root, '.runtime.json'), 'utf8'),
    ) as { version: string; platform: string; arch: string; packSha256: string; files: string[] }

    expect(marker).toMatchObject({
      version: pack.version,
      platform: 'linux',
      arch: 'x64',
      packSha256: pack.archiveSha256,
      files: [...CUDA_PROVIDER_FILES],
    })

    expect((await fs.readdir(appPackageRoot)).sort()).toEqual(appBefore)

    await expect(
      fs.stat(path.join(appPackageRoot, 'bin', 'napi-v6', 'linux', 'x64', CUDA_FILE)),
    ).rejects.toMatchObject({ code: 'ENOENT' })
  })
})

describe('CUDA runtime overlay lifecycle', () => {
  it('rebuilds when the marker is stale and reuses a valid overlay', async () => {
    await installFakePack(pack)

    const params = {
      pack,
      storageRoot: ROOT,
      appPackageRoot,
      commonPackageRoot,
      platform: 'linux',
      arch: 'x64',
    }

    const first = await runtime.ensureCudaRuntime(params)
    const markerPath = path.join(first.root, '.runtime.json')
    const valid = JSON.parse(await fs.readFile(markerPath, 'utf8')) as Record<string, unknown>

    await runtime.ensureCudaRuntime(params)
    expect(JSON.parse(await fs.readFile(markerPath, 'utf8'))).toEqual(valid)

    await fs.writeFile(markerPath, JSON.stringify({ ...valid, packSha256: 'b'.repeat(64) }))
    await runtime.ensureCudaRuntime(params)

    const rebuilt = JSON.parse(await fs.readFile(markerPath, 'utf8')) as { packSha256: string }

    expect(rebuilt.packSha256).toBe(pack.archiveSha256)
  })

  it('rejects a pack whose version or install state does not match', async () => {
    const params = {
      storageRoot: ROOT,
      appPackageRoot,
      commonPackageRoot,
      platform: 'linux',
      arch: 'x64',
    }

    await expect(
      runtime.ensureCudaRuntime({ ...params, pack: { ...pack, version: '1.30.0' } }),
    ).rejects.toThrow('version does not match')

    await expect(runtime.ensureCudaRuntime({ ...params, pack })).rejects.toThrow('not installed')
  })

  it('removes only the runtime overlay', async () => {
    await installFakePack(pack)
    const sentinel = path.join(ROOT, 'keep.txt')

    await fs.writeFile(sentinel, 'keep')

    const handle = await runtime.ensureCudaRuntime({
      pack,
      storageRoot: ROOT,
      appPackageRoot,
      commonPackageRoot,
      platform: 'linux',
      arch: 'x64',
    })

    await runtime.removeCudaRuntime({ storageRoot: ROOT, version: pack.version })

    await expect(fs.stat(handle.root)).rejects.toMatchObject({ code: 'ENOENT' })
    expect(await fs.readFile(sentinel, 'utf8')).toBe('keep')
  })
})
