import { isEmpty, isNil } from 'lodash-es'
import { z } from 'zod'

import {
  DEPTH_MODES,
  MATTING_FITS,
  MATTING_KERNELS,
  MATTING_NORMALIZATIONS,
  MODEL_ROLES,
  MODEL_TIER_IDS_BY_ROLE,
  MODEL_TIERS,
  type ModelLicense,
  type ModelTier,
  normalizeLicenseId,
} from './model-constants'

const MODEL_ID_PATTERN = /^[a-z0-9][a-z0-9.-]*$/
const SHA256_PATTERN = /^[0-9a-f]{64}$/

export const MODEL_DOWNLOAD_HOSTS = [
  'github.com',
  'release-assets.githubusercontent.com',
  'objects.githubusercontent.com',
] as const

const MODEL_DOWNLOAD_HOST_SET = new Set<string>(MODEL_DOWNLOAD_HOSTS)

export const ModelIdSchema = z.string().regex(MODEL_ID_PATTERN)

const DepthInputSchema = z.object({
  size: z.number().int().positive(),
  divisor: z.number().int().positive(),
  mean: z.array(z.number()).length(3),
  std: z.array(z.number()).length(3),
  resample: z.number().int().min(0).max(5),
})

export type DepthInput = z.infer<typeof DepthInputSchema>

const ModelProviderSettingSchema = z.object({
  provider: z.string().min(1),
  deviceId: z.number().int().min(0).optional(),
  // CoreML compiled-model cache for the models whose cold build is the slow half.
  mlProgram: z.boolean().optional(),
  // Provider for a video job. The bench crossover puts a single frame on cpu.
  videoProvider: z.string().min(1).optional(),
})

/**
 * Native engine provider per platform, filled from the measured bench.
 */
const ModelProvidersSchema = z
  .object({
    darwin: ModelProviderSettingSchema,
    win32: ModelProviderSettingSchema,
    linux: ModelProviderSettingSchema,
  })
  .partial()

const ModelLicenseNoticeSchema = z.object({
  text: z.string().min(1),
  links: z.array(z.url()).min(1),
})

export const BuiltinModelSchema = z
  .object({
    id: ModelIdSchema,
    name: z.string().min(1),
    role: z.enum(MODEL_ROLES),
    tier: z.enum(MODEL_TIERS).optional() satisfies z.ZodType<ModelTier | undefined>,
    archiveUrl: z.url(),
    archiveBytes: z.number().int().positive(),
    extractedBytes: z.number().int().positive(),
    archiveSha256: z.string().regex(SHA256_PATTERN),
    license: z.string().min(1),
    // Only for a license outside the SPDX list.
    licenseUrl: z.url().optional(),
    licenseNotice: ModelLicenseNoticeSchema.optional(),
    minFreeMemoryMb: z.number().int().positive(),
    mattingNormalization: z.enum(MATTING_NORMALIZATIONS).optional(),
    mattingFit: z.enum(MATTING_FITS).optional(),
    mattingKernel: z.enum(MATTING_KERNELS).optional(),
    intraOpNumThreads: z.number().int().positive().optional(),
    depthMode: z.enum(DEPTH_MODES).optional(),
    depthInput: DepthInputSchema.optional(),
    providers: ModelProvidersSchema.optional(),
  })
  .superRefine((model, ctx) => {
    const archiveUrl = parseUrl(model.archiveUrl)
    const tierIds = MODEL_TIER_IDS_BY_ROLE[model.role]

    if (
      isNil(archiveUrl) ||
      archiveUrl.protocol !== 'https:' ||
      !MODEL_DOWNLOAD_HOST_SET.has(archiveUrl.hostname) ||
      !archiveUrl.pathname.endsWith('.tar.zst')
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['archiveUrl'],
        message: 'Archive URL must be an HTTPS .tar.zst on an allowed download host',
      })
    }

    if (isEmpty(tierIds)) {
      if (!isNil(model.tier)) {
        ctx.addIssue({
          code: 'custom',
          path: ['tier'],
          message: `${model.role} has no tier`,
        })
      }

      return
    }

    if (isNil(model.tier) || !tierIds.includes(model.tier)) {
      ctx.addIssue({
        code: 'custom',
        path: ['tier'],
        message: `${model.role} needs one of ${tierIds.join(', ')}`,
      })
    }
  })

export type BuiltinModel = z.infer<typeof BuiltinModelSchema>

/**
 * Display license for the install view.
 * The archive keeps the full license text at the model root.
 */
export function modelLicense(license: string, url?: string): ModelLicense {
  if (!isNil(url)) {
    return { id: license.replace('LicenseRef-', ''), url }
  }

  const id = normalizeLicenseId(license)

  return {
    id,
    url: `https://spdx.org/licenses/${encodeURIComponent(id)}.html`,
  }
}

function parseUrl(value: string): URL | null {
  try {
    return new URL(value)
  } catch {
    return null
  }
}
