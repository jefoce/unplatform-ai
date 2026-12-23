import { z } from 'zod'

import { isOneOf } from '../guards'
import { MODEL_DOWNLOAD_HOSTS } from '../models/model-schema'

/**
 * Bundled onnxruntime-node version the engine packs must match.
 */
export const ONNXRUNTIME_VERSION = '1.31.1'

export const ENGINE_PACK_PLATFORMS = ['linux-x64'] as const

export type EnginePackPlatform = (typeof ENGINE_PACK_PLATFORMS)[number]

export const ENGINE_PACK_PROVIDERS = ['cuda'] as const

export type EnginePackProvider = (typeof ENGINE_PACK_PROVIDERS)[number]

export const ENGINE_PACK_LICENSES = ['MIT'] as const

export type EnginePackLicense = (typeof ENGINE_PACK_LICENSES)[number]

/**
 * Provider libraries the CUDA pack extracts beside the bundled runtime.
 */
export const CUDA_PROVIDER_FILES = [
  'libonnxruntime_providers_cuda.so',
  'libonnxruntime_providers_shared.so',
] as const

const ENGINE_PACK_ID_PATTERN = /^[a-z0-9][a-z0-9.-]*$/
const SHA256_PATTERN = /^[0-9a-f]{64}$/
const FILE_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/
const DOWNLOAD_HOSTS = new Set<string>(MODEL_DOWNLOAD_HOSTS)

export const EnginePackIdSchema = z.string().regex(ENGINE_PACK_ID_PATTERN)

export const EnginePackSchema = z
  .object({
    id: EnginePackIdSchema,
    name: z.string().min(1),
    platforms: z.array(z.enum(ENGINE_PACK_PLATFORMS)).min(1),
    version: z.string().min(1),
    provider: z.enum(ENGINE_PACK_PROVIDERS),
    license: z.enum(ENGINE_PACK_LICENSES),
    archiveUrl: z.url(),
    archiveBytes: z.number().int().positive(),
    archiveSha256: z.string().regex(SHA256_PATTERN),
    files: z.array(z.string().regex(FILE_NAME_PATTERN)).min(1),
    description: z.string().min(1).optional(),
    docsUrl: z.url().optional(),
  })
  .superRefine((pack, ctx) => {
    if (pack.version !== ONNXRUNTIME_VERSION) {
      ctx.addIssue({
        code: 'custom',
        path: ['version'],
        message: `Engine pack version must match onnxruntime-node ${ONNXRUNTIME_VERSION}`,
      })
    }

    if (!isGithubReleaseArchive(pack.archiveUrl)) {
      ctx.addIssue({
        code: 'custom',
        path: ['archiveUrl'],
        message: 'Archive URL must be an HTTPS GitHub release .tgz on an allowed download host',
      })
    }

    if (new Set(pack.files).size !== pack.files.length) {
      ctx.addIssue({
        code: 'custom',
        path: ['files'],
        message: 'Engine pack files must be unique',
      })
    }
  })

export type EnginePack = z.infer<typeof EnginePackSchema>

/**
 * Built-in engine packs published outside the installer.
 * Each archive is extracted from a pinned GitHub release asset.
 */
export const ENGINE_PACKS = [
  {
    id: 'onnxruntime-cuda',
    name: 'NVIDIA CUDA runtime',
    platforms: ['linux-x64'],
    version: ONNXRUNTIME_VERSION,
    provider: 'cuda',
    license: 'MIT',
    archiveUrl:
      'https://github.com/microsoft/onnxruntime/releases/download/v1.31.1/onnxruntime-linux-x64-gpu_cuda12-1.31.1.tgz',
    archiveBytes: 450_233_079,
    archiveSha256: '57cd51f677eca19a269cdba31b0c16c15d73a8feea41f170aa8b750447ab1f70',
    files: [...CUDA_PROVIDER_FILES],
    description:
      'ONNX Runtime CUDA 12 provider libraries. Downloaded on request and loaded beside the bundled runtime.',
    docsUrl: 'https://onnxruntime.ai/docs/execution-providers/CUDA-ExecutionProvider.html',
  },
] satisfies readonly EnginePack[]

/**
 * Platform key used by engine pack manifests, like linux-x64.
 */
export function enginePlatformKey(platform: string, arch: string): string {
  return `${platform}-${arch}`
}

export function isEnginePlatformSupported(platformKey: string): platformKey is EnginePackPlatform {
  return isOneOf(ENGINE_PACK_PLATFORMS, platformKey)
}

export function findEnginePack(id: string): EnginePack | null {
  return (
    ENGINE_PACKS.find((pack) => {
      return pack.id === id
    }) ?? null
  )
}

export function enginePacksForPlatform(platformKey: string): EnginePack[] {
  return ENGINE_PACKS.filter((pack) => {
    return (pack.platforms as readonly string[]).includes(platformKey)
  })
}

function isGithubReleaseArchive(value: string): boolean {
  let url: URL

  try {
    url = new URL(value)
  } catch {
    return false
  }

  if (url.protocol !== 'https:' || !DOWNLOAD_HOSTS.has(url.hostname)) {
    return false
  }

  return url.pathname.includes('/releases/download/') && url.pathname.endsWith('.tgz')
}

export function enginePackIsCompatible(pack: EnginePack): boolean {
  return pack.version === ONNXRUNTIME_VERSION
}
