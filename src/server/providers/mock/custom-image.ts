import 'server-only'

import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import { aspectSize, type PixelSize } from '@/core/media/geometry'
import { renderPromptForApi } from '@/core/prompt-tokens'
import type { ImageGenerationInput } from '@/core/schemas/image-record'
import type { TestResult } from '@/core/types'

import { demoFilePath, type MatchedGeneration, matchGeneration } from '../../demo/fixtures'
import sharp from '../../media/sharp'
import { recordMockBody } from '../../services/mock-body'
import { buildImageBody } from '../custom/body'
import type {
  EndpointSignal,
  ImageGenerateParams,
  ImageProvider,
  ImageResult,
  ImageResultItem,
  JobRef,
  ProviderImageModelList,
} from '../types'
import {
  customMockJobFailedError,
  customMockUnavailableError,
  customMockWorkflowInvalidError,
} from './custom-errors'
import { recordCustomMockImagePrompt } from './custom-image-prompts'
import { recordCustomMockDelete } from './custom-job-deletes'
import {
  type CustomMockCatalog,
  customMockCatalog,
  customMockEndpointSignal,
  type CustomMockOptions,
  customMockScenario,
  toProviderImageModel,
} from './custom-models'

const SHORT_SIDE = 1024

interface MockBackground {
  r: number
  g: number
  b: number
}

const BACKGROUND: MockBackground = { r: 51, g: 65, b: 85 }

function backgroundForSeed(seed: number | null, index: number): MockBackground {
  if (isNil(seed)) {
    return BACKGROUND
  }

  const value = seed + index

  return { r: (value * 37 + 17) % 256, g: (value * 53 + 29) % 256, b: (value * 71 + 43) % 256 }
}

/** In-process upai/1 image adapter for `CUSTOM_ENDPOINT_MOCK=1`. */
export function createCustomMockImageProvider(options: CustomMockOptions): ImageProvider {
  const scenario = customMockScenario(options)

  return {
    id: 'custom',
    isConfigured,
    generate,
    deleteResult,
    listModels,
    listEndpoints,
    testConnection,
  }

  function catalog(): CustomMockCatalog {
    return customMockCatalog({ scenario })
  }

  async function generate(params: ImageGenerateParams): Promise<ImageResult> {
    assertReachable()
    assertPrompt(params.input.prompt)

    recordCustomMockImagePrompt(renderPromptForApi(params.input.prompt.trim(), params.preset))
    recordMockBody({ provider: 'custom', kind: 'image', body: buildImageBody(params) })

    const count = Math.max(1, params.input.count)

    const match = matchGeneration({
      kind: 'image',
      presetId: params.preset.id,
      prompt: params.input.prompt,
    })

    const items = await imageItems({
      input: params.input,
      count,
      match,
      start: params.start ?? 0,
    })

    const jobId = randomUUID()

    return {
      items,
      costUsd: 0,
      job: { jobId, submittedAt: new Date().toISOString() },
    }
  }

  async function listModels(): Promise<ProviderImageModelList> {
    const current = catalog()

    return {
      models: current.image.map(toProviderImageModel),
      isFresh: current.isReachable,
    }
  }

  async function listEndpoints(modelId: string): Promise<EndpointSignal> {
    return customMockEndpointSignal({ catalog: catalog(), modelId })
  }

  async function testConnection(): Promise<TestResult> {
    if (!catalog().isReachable) {
      return { ok: false, error: 'ComfyUI is not reachable. Start ComfyUI, then try again.' }
    }

    return { ok: true, mock: true }
  }

  function assertReachable(): void {
    if (catalog().isReachable) {
      return
    }

    throw customMockUnavailableError()
  }
}

function isConfigured(): boolean {
  return true
}

async function deleteResult(job: JobRef): Promise<void> {
  recordCustomMockDelete(job, 'image')
}

const MEDIA_TYPE_BY_EXT: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
}

interface ImageItemsParams {
  input: ImageGenerationInput
  count: number
  match: MatchedGeneration | null
  start: number
}

async function imageItems(params: ImageItemsParams): Promise<ImageResultItem[]> {
  const { input, count, match, start } = params
  const size = sizeFor(input)

  const items: ImageResultItem[] = []

  for (let index = 0; index < count; index += 1) {
    const item = await fixtureItem(match?.output.images?.[start + index])

    if (!isNil(item)) {
      items.push(item)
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
        background: backgroundForSeed(input.seed, index),
      },
    })
      .png()
      .toBuffer()

    items.push({ b64: png.toString('base64'), mediaType: 'image/png' })
  }

  return items
}

async function fixtureItem(relative: string | undefined): Promise<ImageResultItem | null> {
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

function sizeFor(input: ImageGenerationInput): PixelSize {
  // Mock ignores resolution. A 1024 short side keeps the encode fast.
  const ratio = aspectSize(input.aspectRatio)

  const longSide = Math.round(
    (SHORT_SIDE * Math.max(ratio.width, ratio.height)) / Math.min(ratio.width, ratio.height),
  )

  if (ratio.width >= ratio.height) {
    return { width: longSide, height: SHORT_SIDE }
  }

  return { width: SHORT_SIDE, height: longSide }
}

function assertPrompt(prompt: string): void {
  if (prompt.includes('[invalid]')) {
    throw customMockWorkflowInvalidError()
  }

  if (prompt.includes('[fail]')) {
    throw customMockJobFailedError()
  }
}
