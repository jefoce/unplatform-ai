import { isNil } from 'lodash-es'
import { z } from 'zod'

import { TOOL_ROLES } from '../tools/tool-types'

const MODEL_ID_PATTERN = /^[a-z0-9][a-z0-9.-]*$/
const REVISION_PATTERN = /^[0-9a-f]{40}$/
const SHA256_PATTERN = /^[0-9a-f]{64}$/
const MODEL_FILE_PATTERN = /\.onnx(?:_data)?$/
const MODEL_HOST = 'huggingface.co'

export const ModelIdSchema = z.string().regex(MODEL_ID_PATTERN)

const ModelLicenseSchema = z.object({
  id: z.string().min(1),
  url: z.url(),
})

export type ModelLicense = z.infer<typeof ModelLicenseSchema>

const ModelFileSchema = z.object({
  path: z.string().min(1),
  url: z.url(),
  sha256: z.string().regex(SHA256_PATTERN),
  bytes: z.number().int().positive(),
})

export type ModelFile = z.infer<typeof ModelFileSchema>

export const BuiltinModelSchema = z
  .object({
    id: ModelIdSchema,
    toolRole: z.enum(TOOL_ROLES),
    title: z.string().min(1),
    revision: z.string().regex(REVISION_PATTERN),
    license: ModelLicenseSchema,
    minFreeMemoryMb: z.number().int().positive(),
    files: z.array(ModelFileSchema).min(1),
  })
  .superRefine((model, ctx) => {
    const licenseUrl = parseUrl(model.license.url)

    if (isNil(licenseUrl) || licenseUrl.protocol !== 'https:') {
      ctx.addIssue({
        code: 'custom',
        path: ['license', 'url'],
        message: 'URL must use HTTPS',
      })
    }

    const names = new Set<string>()

    for (const [index, file] of model.files.entries()) {
      const name = modelFileName(file.path)

      if (!MODEL_FILE_PATTERN.test(name)) {
        ctx.addIssue({
          code: 'custom',
          path: ['files', index, 'path'],
          message: 'Only .onnx and .onnx_data files are allowed',
        })
      }

      if (names.has(name)) {
        ctx.addIssue({
          code: 'custom',
          path: ['files', index, 'path'],
          message: 'File names must be unique inside one revision',
        })
      }

      names.add(name)

      if (!isModelUrl({ value: file.url, revision: model.revision, filePath: file.path })) {
        ctx.addIssue({
          code: 'custom',
          path: ['files', index, 'url'],
          message: 'URL must be HTTPS on huggingface.co and pin the revision and file path',
        })
      }
    }
  })

export type BuiltinModel = z.infer<typeof BuiltinModelSchema>

/**
 * Last segment of a manifest path.
 * Files stay flat inside the revision folder.
 */
export function modelFileName(filePath: string): string {
  return filePath.slice(filePath.lastIndexOf('/') + 1)
}

interface ModelUrlParams {
  value: string
  revision: string
  filePath: string
}

function isModelUrl(params: ModelUrlParams): boolean {
  const { value, revision, filePath } = params
  const url = parseUrl(value)

  if (isNil(url)) {
    return false
  }

  return (
    url.protocol === 'https:' &&
    url.hostname === MODEL_HOST &&
    url.pathname.includes(`/${revision}/`) &&
    url.pathname.endsWith(`/${filePath}`)
  )
}

function parseUrl(value: string): URL | null {
  try {
    return new URL(value)
  } catch {
    return null
  }
}
