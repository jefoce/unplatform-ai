import 'server-only'

import path from 'node:path'

import { z } from 'zod'

import { type EnginePack, ONNXRUNTIME_VERSION } from '@/core/engines/engine-pack'

import { STORAGE_ROOT } from '../paths'

export const RUNTIME_MARKER_FILE = '.runtime.json'

const RuntimeMarkerSchema = z.object({
  version: z.string().min(1),
  platform: z.string().min(1),
  arch: z.string().min(1),
  packSha256: z.string().regex(/^[0-9a-f]{64}$/),
  files: z.array(z.string().min(1)).min(1),
  createdAt: z.string().min(1),
})

export type RuntimeMarker = z.infer<typeof RuntimeMarkerSchema>

export interface CudaRuntimePlanParams {
  storageRoot: string
  version: string
  platform: string
  arch: string
  appPackageRoot: string
  commonPackageRoot: string
  packDir: string
  providerFiles: readonly string[]
  root?: string
}

export interface CudaRuntimePlan {
  root: string
  indexJs: string
  markerPath: string
  packageJson: string
  distDir: string
  libDir: string
  commonDir: string
  binDir: string
  appBinDir: string
  appPackageRoot: string
  commonPackageRoot: string
  packDir: string
  providerFiles: readonly string[]
}

export interface CudaRuntimeHandle {
  root: string
  indexJs: string
}

export interface CudaRuntimeRootParams {
  storageRoot?: string
  version?: string
}

/**
 * Runtime overlay folder for one ONNX Runtime version.
 */
export function cudaRuntimeRoot(params: CudaRuntimeRootParams = {}): string {
  const storageRoot = params.storageRoot ?? STORAGE_ROOT
  const version = params.version ?? ONNXRUNTIME_VERSION

  return path.join(storageRoot, 'runtime', 'onnxruntime', version)
}

export function planCudaRuntime(params: CudaRuntimePlanParams): CudaRuntimePlan {
  const root =
    params.root ?? cudaRuntimeRoot({ storageRoot: params.storageRoot, version: params.version })

  return {
    root,
    indexJs: path.join(root, 'dist', 'index.js'),
    markerPath: path.join(root, RUNTIME_MARKER_FILE),
    packageJson: path.join(root, 'package.json'),
    distDir: path.join(root, 'dist'),
    libDir: path.join(root, 'lib'),
    commonDir: path.join(root, 'node_modules', 'onnxruntime-common'),
    binDir: path.join(root, 'bin', 'napi-v6', params.platform, params.arch),
    appBinDir: path.join(params.appPackageRoot, 'bin', 'napi-v6', params.platform, params.arch),
    appPackageRoot: params.appPackageRoot,
    commonPackageRoot: params.commonPackageRoot,
    packDir: params.packDir,
    providerFiles: [...params.providerFiles],
  }
}

export function runtimeMarkerText(pack: EnginePack): string {
  const marker = {
    version: pack.version,
    platform: 'linux',
    arch: 'x64',
    packSha256: pack.archiveSha256,
    files: [...pack.files],
    createdAt: new Date().toISOString(),
  }

  return `${JSON.stringify(marker)}\n`
}

export function parseRuntimeMarker(raw: string): RuntimeMarker | null {
  try {
    const parsed = RuntimeMarkerSchema.safeParse(JSON.parse(raw))

    if (!parsed.success) {
      return null
    }

    return parsed.data
  } catch {
    return null
  }
}
