import { writeFile } from 'node:fs/promises'

import { uniq } from 'lodash-es'
import { beforeAll, describe, expect, it } from 'vitest'

import { VIDEO_PRESETS } from '../src/core/presets'
import { primaryBinding } from '../src/core/presets/common/bindings'
import { IMAGE_PRESETS } from '../src/core/presets/image'
import { IMAGE_CONTRACT_CHECKS } from './helpers/catalog-contract-image'
import { VIDEO_CONTRACT_CHECKS } from './helpers/catalog-contract-video'
import {
  type CatalogSnapshot,
  createCatalogSnapshot,
  endpointPricingSkus,
  type ImageCatalogModel,
  type ImageEndpointsFile,
  parseImageCatalogResponse,
  parseImageEndpointsResponse,
  parseVideoCatalogResponse,
  type VideoCatalogModel,
} from './helpers/catalog-snapshot'

const MODELS_URL = 'https://openrouter.ai/api/v1/videos/models'
const IMAGE_MODELS_URL = 'https://openrouter.ai/api/v1/images/models'
const FIXTURE_URL = new URL('./fixtures/image-live-prices.json', import.meta.url)
const FETCH_TIMEOUT_MS = 30_000
const TEST_TIMEOUT_MS = 35_000

interface CheckRow {
  presetId: string
  capability: string
  violations: readonly string[]
}

const isLive = process.env.LIVE_CATALOG === '1'
const isWriteFixture = process.env.WRITE_IMAGE_PRICE_FIXTURE === '1'

function expectRow(row: CheckRow): void {
  const detail = row.violations.join(' | ')

  expect(row.violations, `${row.presetId} ${row.capability}: ${detail}`).toEqual([])
}

async function fetchJson(url: string, label: string): Promise<unknown> {
  const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) })

  expect(res.ok, `${label} OpenRouter ${res.status} ${res.statusText}`).toBe(true)

  const raw: unknown = await res.json()

  return raw
}

async function fetchVideoModels(): Promise<VideoCatalogModel[]> {
  return parseVideoCatalogResponse(await fetchJson(MODELS_URL, 'videos'))
}

async function fetchImageModels(): Promise<ImageCatalogModel[]> {
  return parseImageCatalogResponse(await fetchJson(IMAGE_MODELS_URL, 'images'))
}

async function fetchImageEndpoints(modelId: string): Promise<ImageEndpointsFile> {
  const raw = await fetchJson(`${IMAGE_MODELS_URL}/${modelId}/endpoints`, modelId)

  return parseImageEndpointsResponse(raw, modelId)
}

describe.skipIf(!isLive)('live OpenRouter catalog', () => {
  let snapshot: CatalogSnapshot

  beforeAll(async () => {
    const [videos, images] = await Promise.all([fetchVideoModels(), fetchImageModels()])
    const imageEndpoints = new Map<string, ImageEndpointsFile>()
    const imagePrices = new Map<string, Record<string, number>>()

    const imageModelIds = uniq(
      IMAGE_PRESETS.map((preset) => {
        return primaryBinding(preset).modelId
      }),
    )

    for (const modelId of imageModelIds) {
      const endpoints = await fetchImageEndpoints(modelId)

      imageEndpoints.set(modelId, endpoints)
      imagePrices.set(modelId, endpointPricingSkus(endpoints))
    }

    snapshot = createCatalogSnapshot({
      dir: 'live',
      videos,
      images,
      imageEndpoints,
    })

    if (isWriteFixture) {
      const sorted = Object.fromEntries(
        [...imagePrices].sort(([left], [right]) => {
          return left.localeCompare(right)
        }),
      )

      await writeFile(FIXTURE_URL, `${JSON.stringify(sorted, null, 2)}\n`)
    }
  }, TEST_TIMEOUT_MS)

  for (const check of VIDEO_CONTRACT_CHECKS) {
    it.each(VIDEO_PRESETS)(`${check.name} $id`, (preset) => {
      expectRow({
        presetId: preset.id,
        capability: check.name,
        violations: check.run(preset, snapshot),
      })
    })
  }

  for (const check of IMAGE_CONTRACT_CHECKS) {
    it.each(IMAGE_PRESETS)(`${check.name} $id`, (preset) => {
      expectRow({
        presetId: preset.id,
        capability: check.name,
        violations: check.run(preset, snapshot),
      })
    })
  }
})
