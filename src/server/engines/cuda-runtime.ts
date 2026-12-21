import 'server-only'

import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'

import { isNil } from 'lodash-es'
import { z } from 'zod'

import {
  type EnginePack,
  enginePackIsCompatible,
  enginePlatformKey,
} from '@/core/engines/engine-pack'

import { removeTreeIn } from '../fs/remove-tree'
import { STORAGE_ROOT } from '../paths'
import { buildOverlay, isRuntimeCurrent, replaceRuntimeDir } from './cuda-runtime-files'
import {
  type CudaRuntimeHandle,
  type CudaRuntimePlanParams,
  cudaRuntimeRoot,
  planCudaRuntime,
} from './cuda-runtime-plan'
import { EnginePackError } from './errors'
import { isEnginePackInstalled, packDir } from './packs'

const PackageManifestSchema = z
  .object({
    name: z.string(),
  })
  .loose()

interface EnsureCudaRuntimeParams {
  pack: EnginePack
  storageRoot?: string
  platform?: string
  arch?: string
  appPackageRoot?: string
  commonPackageRoot?: string
}

interface BuildRuntimeParams {
  planParams: CudaRuntimePlanParams
  pack: EnginePack
}

interface SupportParams {
  pack: EnginePack
  platform: string
  arch: string
}

interface RemoveCudaRuntimeParams {
  storageRoot?: string
  version?: string
}

interface RuntimeDefaultsParams {
  params: EnsureCudaRuntimeParams
  storageRoot: string
  platform: string
  arch: string
}

function assertCudaRuntimeSupport(params: SupportParams): void {
  if (enginePlatformKey(params.platform, params.arch) !== 'linux-x64') {
    throw new EnginePackError('file', 'CUDA runtime is only built for linux-x64')
  }

  if (!enginePackIsCompatible(params.pack)) {
    throw new EnginePackError('file', 'Engine pack version does not match the bundled runtime')
  }
}

/**
 * Builds or reuses the runtime overlay that loads the CUDA providers beside
 * the bundled libonnxruntime. The app package stays read only.
 */
export async function ensureCudaRuntime(
  params: EnsureCudaRuntimeParams,
): Promise<CudaRuntimeHandle> {
  const { pack } = params
  const platform = params.platform ?? process.platform
  const arch = params.arch ?? process.arch
  const storageRoot = params.storageRoot ?? STORAGE_ROOT

  assertCudaRuntimeSupport({ pack, platform, arch })

  if (!(await isEnginePackInstalled(pack))) {
    throw new EnginePackError('file', 'Engine pack is not installed')
  }

  const planParams = await resolvePlanParams({
    params: { ...params, platform, arch },
    storageRoot,
    platform,
    arch,
  })

  const plan = planCudaRuntime(planParams)

  if (!(await isRuntimeCurrent(plan, pack))) {
    await buildRuntime({ planParams, pack })
  }

  return { root: plan.root, indexJs: plan.indexJs }
}

/**
 * Removes the runtime overlay of one version, keeping the storage root intact.
 */
export async function removeCudaRuntime(params: RemoveCudaRuntimeParams = {}): Promise<void> {
  const storageRoot = params.storageRoot ?? STORAGE_ROOT
  const root = cudaRuntimeRoot(params)
  const runtimeRoot = path.join(storageRoot, 'runtime')

  await removeTreeIn({ root: runtimeRoot, dir: root })
}

async function resolvePlanParams(params: RuntimeDefaultsParams): Promise<CudaRuntimePlanParams> {
  const appPackageRoot = params.params.appPackageRoot ?? defaultAppPackageRoot()

  const commonPackageRoot =
    params.params.commonPackageRoot ?? (await defaultCommonPackageRoot(appPackageRoot))

  return {
    storageRoot: params.storageRoot,
    version: params.params.pack.version,
    platform: params.platform,
    arch: params.arch,
    appPackageRoot,
    commonPackageRoot,
    packDir: packDir(params.params.pack),
    providerFiles: params.params.pack.files,
  }
}

async function buildRuntime(params: BuildRuntimeParams): Promise<void> {
  const { planParams, pack } = params
  const plan = planCudaRuntime(planParams)
  const runtimeParent = path.dirname(plan.root)
  const tempRoot = path.join(runtimeParent, `.${pack.version}.tmp-${randomUUID()}`)

  await fs.mkdir(runtimeParent, { recursive: true, mode: 0o700 })

  try {
    await buildOverlay({
      plan: planCudaRuntime({ ...planParams, root: tempRoot }),
      pack,
    })

    await replaceRuntimeDir({
      storageRoot: planParams.storageRoot,
      target: plan.root,
      tempDir: tempRoot,
      version: pack.version,
    })
  } catch (error) {
    await removeTreeIn({ root: runtimeParent, dir: tempRoot }).catch(() => {})

    throw error
  }
}

function defaultAppPackageRoot(): string {
  const require = createRequire(import.meta.url)

  return path.dirname(require.resolve('onnxruntime-node/package.json'))
}

async function defaultCommonPackageRoot(appPackageRoot: string): Promise<string> {
  const candidate = path.join(path.dirname(appPackageRoot), 'onnxruntime-common')
  const raw = await readManifest(path.join(candidate, 'package.json'))

  if (isNil(raw)) {
    throw new EnginePackError('file', 'Could not find the onnxruntime-common package')
  }

  const parsed = PackageManifestSchema.safeParse(JSON.parse(raw))

  if (!parsed.success || parsed.data.name !== 'onnxruntime-common') {
    throw new EnginePackError('file', 'Could not find the onnxruntime-common package')
  }

  return candidate
}

async function readManifest(manifestPath: string): Promise<string | null> {
  return fs.readFile(manifestPath, 'utf8').catch(() => {
    return null
  })
}
