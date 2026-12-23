import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { isEmpty, isNil } from 'lodash-es'
import { z } from 'zod'

const SNAPSHOT_DIR_PATTERN = /^live-\d{4}-\d{2}-\d{2}$/u
const SNAPSHOT_PARENT = path.join(process.cwd(), 'tests/fixtures/openrouter')

const ParameterSpecSchema = z
  .object({
    type: z.string().optional(),
    values: z.array(z.union([z.string(), z.number()])).nullish(),
    default: z.union([z.string(), z.number(), z.boolean()]).nullish(),
    min: z.number().nullish(),
    max: z.number().nullish(),
  })
  .loose()

const ParameterMapSchema = z.record(z.string(), ParameterSpecSchema)

const InputModalitySchema = z
  .object({
    type: z.string(),
    supported_inputs: ParameterMapSchema.nullish(),
  })
  .loose()

const OutputModalitySchema = z
  .object({
    type: z.string(),
    supported_parameters: ParameterMapSchema.nullish(),
  })
  .loose()

const VideoModelSchema = z
  .object({
    id: z.string(),
    supported_resolutions: z.array(z.string()).nullish(),
    supported_aspect_ratios: z.array(z.string()).nullish(),
    supported_durations: z.array(z.number()).nullish(),
    supported_qualities: z.array(z.string()).nullish(),
    supported_sizes: z.array(z.string()).nullish(),
    supported_frame_images: z.array(z.string()).nullish(),
    generate_audio: z.boolean().nullish(),
    seed: z.boolean().nullish(),
    pricing_skus: z.record(z.string(), z.union([z.string(), z.number()])).nullish(),
    input_modalities: z.array(InputModalitySchema).nullish(),
    output_modalities: z.array(OutputModalitySchema).nullish(),
  })
  .loose()

const ImageModelSchema = z
  .object({
    id: z.string(),
    supported_parameters: ParameterMapSchema.nullish(),
    input_modalities: z.array(InputModalitySchema).nullish(),
    output_modalities: z.array(OutputModalitySchema).nullish(),
    endpoints: z.string().nullish(),
  })
  .loose()

const VideoCatalogFileSchema = z
  .object({
    data: z.array(VideoModelSchema),
  })
  .loose()

const ImageCatalogFileSchema = z
  .object({
    data: z.array(ImageModelSchema),
  })
  .loose()

const EndpointPricingLineSchema = z
  .object({
    billable: z.string(),
    unit: z.string(),
    cost_usd: z.number(),
    variant: z.string().optional(),
  })
  .loose()

const CatalogEndpointSchema = z
  .object({
    provider_name: z.string(),
    provider_slug: z.string(),
    provider_tag: z.string().optional(),
    supported_parameters: ParameterMapSchema.optional(),
    pricing: z.array(EndpointPricingLineSchema).default([]),
  })
  .loose()

const ImageEndpointsFileSchema = z
  .object({
    id: z.string(),
    endpoints: z.array(CatalogEndpointSchema),
  })
  .loose()

const ImageEndpointsResponseSchema = z
  .object({
    data: z
      .object({
        id: z.string().optional(),
        endpoints: z.array(z.unknown()),
      })
      .loose(),
  })
  .loose()

export type ParameterSpec = z.infer<typeof ParameterSpecSchema>
export type VideoCatalogModel = z.infer<typeof VideoModelSchema>
export type ImageCatalogModel = z.infer<typeof ImageModelSchema>
export type ImageEndpointsFile = z.infer<typeof ImageEndpointsFileSchema>

export interface CatalogSnapshot {
  dir: string
  videos: readonly VideoCatalogModel[]
  images: readonly ImageCatalogModel[]
  videoById: ReadonlyMap<string, VideoCatalogModel>
  imageById: ReadonlyMap<string, ImageCatalogModel>
  imageEndpoints: ReadonlyMap<string, ImageEndpointsFile>
}

export interface CreateCatalogSnapshotParams {
  dir: string
  videos: readonly VideoCatalogModel[]
  images: readonly ImageCatalogModel[]
  imageEndpoints: ReadonlyMap<string, ImageEndpointsFile>
}

export interface ListDiff {
  presetOnly: string[]
  liveOnly: string[]
}

export function findLatestSnapshotDir(parent = SNAPSHOT_PARENT): string {
  const entries = readdirSync(parent, { withFileTypes: true })

  const names = entries
    .filter((entry) => {
      return entry.isDirectory() && SNAPSHOT_DIR_PATTERN.test(entry.name)
    })
    .map((entry) => {
      return entry.name
    })
    .sort()

  const latest = names.at(-1)

  if (isNil(latest)) {
    throw new Error(`No live snapshot folder in ${parent}`)
  }

  return path.join(parent, latest)
}

export function endpointFileName(modelId: string): string {
  return `${modelId.replaceAll('/', '_')}-endpoints.json`
}

export function parseVideoCatalogResponse(raw: unknown): VideoCatalogModel[] {
  return VideoCatalogFileSchema.parse(raw).data
}

export function parseImageCatalogResponse(raw: unknown): ImageCatalogModel[] {
  return ImageCatalogFileSchema.parse(raw).data
}

export function parseImageEndpointsResponse(raw: unknown, modelId: string): ImageEndpointsFile {
  const parsed = ImageEndpointsResponseSchema.parse(raw)

  return ImageEndpointsFileSchema.parse({
    id: parsed.data.id ?? modelId,
    endpoints: parsed.data.endpoints,
  })
}

export function createCatalogSnapshot(params: CreateCatalogSnapshotParams): CatalogSnapshot {
  const { dir, videos, images, imageEndpoints } = params
  const videoById = new Map<string, VideoCatalogModel>()
  const imageById = new Map<string, ImageCatalogModel>()

  for (const model of videos) {
    videoById.set(model.id, model)
  }

  for (const model of images) {
    imageById.set(model.id, model)
  }

  return { dir, videos, images, videoById, imageById, imageEndpoints }
}

export function loadCatalogSnapshot(dir = findLatestSnapshotDir()): CatalogSnapshot {
  const videos = readJsonFile(path.join(dir, 'videos-models.json'), VideoCatalogFileSchema).data
  const images = readJsonFile(path.join(dir, 'images-models.json'), ImageCatalogFileSchema).data
  const imageEndpoints = new Map<string, ImageEndpointsFile>()

  for (const model of images) {
    const endpoints = loadImageEndpoints(dir, model.id)

    if (!isNil(endpoints)) {
      imageEndpoints.set(model.id, endpoints)
    }
  }

  return createCatalogSnapshot({ dir, videos, images, imageEndpoints })
}

export function loadImageEndpoints(dir: string, modelId: string): ImageEndpointsFile | null {
  const filePath = path.join(dir, endpointFileName(modelId))

  if (!existsSync(filePath)) {
    return null
  }

  return readJsonFile(filePath, ImageEndpointsFileSchema)
}

export function videoOutputParameters(model: VideoCatalogModel): Record<string, ParameterSpec> {
  return model.output_modalities?.[0]?.supported_parameters ?? {}
}

export function imageSupportedParameters(model: ImageCatalogModel): Record<string, ParameterSpec> {
  return model.supported_parameters ?? {}
}

export function imageOutputParameters(model: ImageCatalogModel): Record<string, ParameterSpec> {
  return model.output_modalities?.[0]?.supported_parameters ?? {}
}

export function diffLists(
  presetValues: readonly unknown[] | null | undefined,
  liveValues: readonly unknown[] | null | undefined,
): ListDiff {
  const presetSet = new Set((presetValues ?? []).map(String))
  const liveSet = new Set((liveValues ?? []).map(String))

  return {
    presetOnly: [...presetSet].filter((value) => {
      return !liveSet.has(value)
    }),
    liveOnly: [...liveSet].filter((value) => {
      return !presetSet.has(value)
    }),
  }
}

export function formatDiff(label: string, diff: ListDiff): string[] {
  const violations: string[] = []

  if (!isEmpty(diff.presetOnly)) {
    violations.push(`${label} preset only: ${diff.presetOnly.join(', ')}`)
  }

  if (!isEmpty(diff.liveOnly)) {
    violations.push(`${label} snapshot only: ${diff.liveOnly.join(', ')}`)
  }

  return violations
}

export function numericPricingSkus(model: VideoCatalogModel): Record<string, number> {
  const skus: Record<string, number> = {}

  for (const [key, value] of Object.entries(model.pricing_skus ?? {})) {
    skus[key] = Number(value)
  }

  return skus
}

export function endpointPricingSkus(file: ImageEndpointsFile): Record<string, number> {
  const skus: Record<string, number> = {}

  for (const endpoint of file.endpoints) {
    for (const line of endpoint.pricing) {
      const variant = line.variant ?? 'base'
      const key = `${line.billable}_${variant.toLowerCase()}_${line.unit}`

      skus[key] = Math.max(skus[key] ?? 0, line.cost_usd)
    }
  }

  return skus
}

function readJsonFile<T>(filePath: string, schema: z.ZodType<T>): T {
  const raw: unknown = JSON.parse(readFileSync(filePath, 'utf8'))

  return schema.parse(raw)
}
