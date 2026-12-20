import 'server-only'

import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isEmpty, isNil } from 'lodash-es'

import { isKeyOf, isNonEmptyString } from '@/core/guards'
import { aspectSize, type PixelSize } from '@/core/media/geometry'
import { primaryBinding } from '@/core/presets/common/bindings'
import { IMAGE_PRESETS } from '@/core/presets/image'
import type { ImageParam, ImagePreset, ImageResolution } from '@/core/presets/image/types'
import type { ImageCostUsage, ImageGenerationInput } from '@/core/schemas/image-record'
import type { TestResult } from '@/core/types'

import { demoFilePath, matchGeneration } from '../../demo/fixtures'
import { globalState } from '../../global-state'
import sharp from '../../media/sharp'
import { recordMockBody } from '../../services/mock-body'
import { buildImageBody } from '../openrouter/images'
import { ProviderError } from '../provider-error'
import type {
  EndpointSignal,
  ImageGenerateParams,
  ImageProvider,
  ImageResult,
  ImageResultItem,
  ProviderImageModel,
  ProviderImageModelList,
} from '../types'

const SHORT_SIDE: Record<ImageResolution, number> = {
  '512': 512,
  '768': 768,
  '1K': 1024,
  '1.5K': 1536,
  '2K': 2048,
  '2.5K': 2560,
  '3.5K': 3584,
  '4K': 4096,
  '8K': 8192,
}

const DEFAULT_SHORT_SIDE = 1024

const MEDIA_TYPE_BY_EXT: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
}

const failures = globalState<Map<string, number>>('mockImageFailures', () => {
  return new Map()
})

/** Mock OpenRouter image adapter. Writes a solid PNG per requested image. */
export function createMockImageProvider(): ImageProvider {
  return {
    id: 'openrouter',
    isConfigured,
    generate,
    listModels,
    listEndpoints,
    testConnection,
  }
}

async function listEndpoints(): Promise<EndpointSignal> {
  return { state: 'present', reason: null }
}

function isConfigured(): boolean {
  return true
}

function isFirstFailure(prompt: string): boolean {
  const isMarked = prompt.includes('[fail]')

  if (!isMarked) {
    return false
  }

  const seen = failures.get(prompt) ?? 0

  failures.set(prompt, seen + 1)

  return seen === 0
}

function sizeFor(input: ImageGenerationInput): PixelSize {
  const ratio = aspectSize(input.aspectRatio)
  let shortSide = DEFAULT_SHORT_SIDE

  if (!isNil(input.resolution) && isKeyOf(SHORT_SIDE, input.resolution)) {
    shortSide = SHORT_SIDE[input.resolution]
  }

  const longSide = Math.round(
    (shortSide * Math.max(ratio.width, ratio.height)) / Math.min(ratio.width, ratio.height),
  )

  if (ratio.width >= ratio.height) {
    return { width: longSide, height: shortSide }
  }

  return { width: shortSide, height: longSide }
}

function colorFor(prompt: string, index: number): string {
  let hash = index

  for (const char of prompt) {
    hash = (hash * 31 + (char.codePointAt(0) ?? 0)) % 0xffffff
  }

  return `#${hash.toString(16).padStart(6, '0')}`
}

/** Mirrors OpenRouter: a field the preset does not declare fails the request. */
export function assertDeclaredFields(params: ImageGenerateParams): void {
  const { preset, input, references } = params
  const attempted: ImageParam[] = []

  if (!isNil(input.resolution)) {
    attempted.push('resolution')
  }

  if (!isNil(input.quality)) {
    attempted.push('quality')
  }

  if (!isNil(input.background)) {
    attempted.push('background')
  }

  if (!isNil(input.seed)) {
    attempted.push('seed')
  }

  if (!isEmpty(references)) {
    attempted.push('input_references')
  }

  if (input.count > 0) {
    attempted.push('n')
  }

  const unsupported = attempted.find((field) => {
    return !preset.params.includes(field)
  })

  if (isNil(unsupported)) {
    return
  }

  const modelId = primaryBinding(preset).modelId
  const message = `${modelId} does not support: ${unsupported}.`

  throw new ProviderError({
    providerId: 'openrouter',
    kind: 'input',
    message,
    storedMessage: message,
    status: 400,
    code: null,
  })
}

/**
 * Returns a real photo from the path in `E2E_MOCK_IMAGE_FIXTURE`.
 * Off outside an E2E run, because the mock normally draws a solid color.
 */
async function e2eFixtureItem(): Promise<FixtureItem | null> {
  if (process.env.E2E !== '1') {
    return null
  }

  const file = process.env.E2E_MOCK_IMAGE_FIXTURE?.trim()

  if (!isNonEmptyString(file)) {
    return null
  }

  const bytes = await fs.readFile(file)

  return {
    b64: bytes.toString('base64'),
    mediaType: MEDIA_TYPE_BY_EXT[path.extname(file).toLowerCase()] ?? 'image/png',
  }
}

/**
 * Realistic usage block so the mock exercises the same storage path as a paid run.
 */
function mockUsage(input: ImageGenerationInput, params: ImageGenerateParams): ImageCostUsage {
  const maskCount = params.masks?.length ?? 0

  return {
    generationId: randomUUID(),
    inputTextTokens: Math.ceil(input.prompt.length / 4),
    inputImageTokens: (params.references.length + maskCount) * 1024,
    outputImageTokens: 1024 * input.count,
    reasoningTokens: null,
    reportedCostUsd: 0,
  }
}

async function generate(params: ImageGenerateParams): Promise<ImageResult> {
  const { input } = params
  const start = params.start ?? 0

  assertDeclaredFields(params)
  recordMockBody({ provider: 'openrouter', kind: 'image', body: buildImageBody(params) })

  if (isFirstFailure(input.prompt)) {
    throw new ProviderError({
      providerId: 'openrouter',
      kind: 'server',
      message: 'Mock image failure',
      storedMessage: 'Mock image failure',
      status: 500,
      code: null,
    })
  }

  const size = sizeFor(input)

  const match = matchGeneration({
    kind: 'image',
    presetId: params.preset.id,
    prompt: input.prompt,
  })

  const items: ImageResultItem[] = []
  const e2eFixture = await e2eFixtureItem()

  for (let index = 0; index < input.count; index += 1) {
    // A demo fixture pins one prompt. The e2e fixture covers every other prompt,
    // so a 7:3 source and a 16:9 mask result can share one mock run.
    const fixture = await fixtureItem(match?.output.images?.[start + index])

    if (!isNil(fixture)) {
      items.push(fixture)
      continue
    }

    if (!isNil(e2eFixture)) {
      items.push(e2eFixture)
      continue
    }

    // A matched fixture defines the output. Only a prompt with no fixture gets a solid PNG.
    if (!isNil(match)) {
      continue
    }

    const png = await sharp({
      create: {
        width: size.width,
        height: size.height,
        channels: 3,
        background: colorFor(input.prompt, index),
      },
    })
      .png()
      .toBuffer()

    items.push({ b64: png.toString('base64'), mediaType: 'image/png' })
  }

  return { items, costUsd: 0, usage: mockUsage(input, params) }
}

interface FixtureItem {
  b64: string
  mediaType: string
}

async function fixtureItem(relative: string | undefined): Promise<FixtureItem | null> {
  if (isNil(relative)) {
    return null
  }

  const file = demoFilePath(relative)

  if (isNil(file)) {
    return null
  }

  const b64 = (await fs.readFile(file)).toString('base64')

  return { b64, mediaType: MEDIA_TYPE_BY_EXT[path.extname(file).toLowerCase()] ?? 'image/png' }
}

function providerModel(preset: ImagePreset): ProviderImageModel {
  return {
    modelId: primaryBinding(preset).modelId,
    resolutions:
      preset.resolutions?.map((option) => {
        return option.value
      }) ?? null,
    aspectRatios: preset.aspectRatios,
    qualities:
      preset.qualities?.map((option) => {
        return option.value
      }) ?? null,
    backgrounds:
      preset.backgrounds?.map((option) => {
        return option.value
      }) ?? null,
    maxN: preset.maxN,
    referenceMax: preset.referenceMax,
    hasSeed: preset.seed,
  }
}

async function listModels(): Promise<ProviderImageModelList> {
  return { models: IMAGE_PRESETS.map(providerModel), isFresh: true }
}

async function testConnection(): Promise<TestResult> {
  return { ok: true, mock: true }
}
