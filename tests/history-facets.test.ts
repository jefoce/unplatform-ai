/* eslint-disable max-lines, max-lines-per-function -- facet cases share one fixture set */
import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { isNil } from 'lodash-es'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type * as FacetsRouteModule from '@/app/api/history/facets/route'
import { UpaiModelListSchema } from '@/core/protocol/upai'
import type * as GenerationsRepoModule from '@/server/repos/generations'
import type * as ImagesRepoModule from '@/server/repos/images'
import type * as FacetsModule from '@/server/services/history-facets'

import { applyFilters } from '../src/core/feed/history-filters'
import type { ImageAspectChoice, ImageResolution } from '../src/core/presets/image/types'
import type { AspectChoice, Resolution } from '../src/core/presets/video/types'
import type { EditVersion } from '../src/core/schemas/edit-stack'
import type { GenerationRecord } from '../src/core/schemas/generation-record'
import type { ImageRecord } from '../src/core/schemas/image-record'
import type { RecordSource } from '../src/core/schemas/record-source'
import type { ToolRecord } from '../src/core/schemas/tool-record'
import type { UploadItem } from '../src/core/schemas/upload-item'
import { uploadGeneration } from '../src/server/jobs/tool-item-video'
import pack from '../src/server/providers/mock/models-core-tools-pack.json'

const ROOT = path.join(os.tmpdir(), `cf-history-facets-${process.pid}-${Date.now()}`)
const PREVIOUS_ROOT = process.env.STORAGE_ROOT

process.env.STORAGE_ROOT = ROOT

vi.mock('@/server/session', () => {
  return {
    hasSession: () => {
      return true
    },
  }
})

let generations: typeof GenerationsRepoModule
let images: typeof ImagesRepoModule
let facets: typeof FacetsModule
let route: typeof FacetsRouteModule

beforeAll(async () => {
  await fs.mkdir(ROOT, { recursive: true })

  generations = await import('@/server/repos/generations')
  images = await import('@/server/repos/images')

  vi.spyOn(generations, 'listGenerations')
  vi.spyOn(generations, 'getGeneration')
  vi.spyOn(images, 'listImages')
  vi.spyOn(images, 'getImage')

  facets = await import('@/server/services/history-facets')
  route = await import('@/app/api/history/facets/route')
})

beforeEach(async () => {
  for (const record of await generations.listGenerations()) {
    await generations.deleteGenerationFiles(record.id)
  }

  for (const record of await images.listImages()) {
    await images.deleteImageFiles(record.id)
  }
})

afterAll(async () => {
  await fs.rm(ROOT, { recursive: true, force: true })

  if (PREVIOUS_ROOT === undefined) {
    delete process.env.STORAGE_ROOT

    return
  }

  process.env.STORAGE_ROOT = PREVIOUS_ROOT
})

interface VideoParams {
  id: string
  createdAt?: string
  presetId?: string
  title?: string
  source?: RecordSource
  resolution?: Resolution
  aspectRatio?: AspectChoice
}

function videoRecord(params: VideoParams): GenerationRecord {
  const {
    id,
    createdAt = '2026-01-01T00:00:00.000Z',
    presetId = 'wan-3.0',
    title = 'Wan 3.0',
    source,
    resolution = '720p',
    aspectRatio = '16:9',
  } = params

  return {
    id,
    createdAt,
    updatedAt: createdAt,
    status: 'completed',
    provider: source?.kind ?? 'openrouter',
    source,
    input: {
      presetId,
      tab: 'frames',
      prompt: 'a cat',
      audio: false,
      duration: 5,
      aspectRatio,
      resolution,
      quality: null,
      frames: { start: null, end: null },
      references: [],
      seed: null,
    },
    preset: { id: presetId, title, slug: 'wan' },
    inputsSnapshot: {},
    seedUsed: null,
    favorite: false,
    cost: {
      pricingVersion: 0,
      currency: 'USD',
      pricePerSec: 0,
      priceSource: 'fallback',
      estimatedUsd: 0,
      actualUsd: 0,
      isByok: null,
      billed: null,
    },
  }
}

interface ImageParams {
  id: string
  createdAt?: string
  presetId?: string
  title?: string
  source?: RecordSource
  resolution?: ImageResolution | null
  aspectRatio?: ImageAspectChoice
}

function imageRecord(params: ImageParams): ImageRecord {
  const {
    id,
    createdAt = '2026-01-01T00:00:00.000Z',
    presetId = 'gemini-3.1-flash-image',
    title = 'Nano Banana 2',
    source,
    resolution = '1K',
    aspectRatio = '1:1',
  } = params

  return {
    id,
    createdAt,
    updatedAt: createdAt,
    status: 'completed',
    provider: source?.kind ?? 'openrouter',
    source,
    preset: { id: presetId, title, slug: 'gemini' },
    input: {
      presetId,
      prompt: 'a cat',
      count: 1,
      aspectRatio,
      resolution,
      quality: null,
      background: null,
      references: [],
      seed: null,
    },
    outputs: [],
    seedUsed: null,
    cost: {
      pricingVersion: 0,
      currency: 'USD',
      unit: 'image',
      estimatedUsd: 0,
      actualUsd: 0,
      priceSource: 'fallback',
      billed: null,
    },
  }
}

function customSource(presetTitle: string, badge: string): RecordSource {
  return {
    kind: 'custom',
    instanceId: 'endpoint-1',
    badge,
    presetTitle,
    workflowName: 'Wan workflow',
    endpointLabel: 'Studio PC',
    local: true,
  }
}

function facetsRequest(kind: string): Request {
  return new Request(`http://127.0.0.1:3000/api/history/facets?kind=${kind}`, {
    headers: { host: '127.0.0.1:3000' },
  })
}

describe('history facets index', () => {
  it('keeps a rebuild equal to incremental create, update and delete', async () => {
    const first = randomUUID()
    const second = randomUUID()
    const third = randomUUID()

    await generations.saveGeneration(
      videoRecord({
        id: first,
        createdAt: '2026-01-01T00:00:00.000Z',
        presetId: 'wan-3.0',
        title: 'Wan 3.0',
      }),
    )

    await generations.saveGeneration(
      videoRecord({
        id: second,
        createdAt: '2026-01-02T00:00:00.000Z',
        presetId: 'seedance-2.0',
        title: 'Seedance 2.0',
      }),
    )

    await generations.saveGeneration(
      videoRecord({
        id: third,
        createdAt: '2026-01-03T00:00:00.000Z',
        presetId: 'wan-3.0',
        title: 'Wan 3.0',
      }),
    )

    const incremental = await facets.getHistoryFacets('video')

    expect(incremental).toEqual(
      facets.buildHistoryFacets({ kind: 'video', records: await generations.listGenerations() }),
    )

    expect(
      incremental.models.map((model) => {
        return model.presetId
      }),
    ).toEqual(['wan-3.0', 'seedance-2.0'])

    expect(incremental.models[0]?.count).toBe(2)

    await generations.saveGeneration(
      videoRecord({
        id: first,
        createdAt: '2026-04-01T00:00:00.000Z',
        presetId: 'wan-3.0',
        title: 'Renamed Wan',
      }),
    )

    const afterUpdate = await facets.getHistoryFacets('video')

    const wan = afterUpdate.models.find((model) => {
      return model.presetId === 'wan-3.0'
    })

    expect(wan?.title).toBe('Renamed Wan')
    expect(wan?.lastAt).toBe('2026-04-01T00:00:00.000Z')

    await generations.deleteGenerationFiles(third)

    const afterDelete = await facets.getHistoryFacets('video')

    expect(
      afterDelete.models.find((model) => {
        return model.presetId === 'wan-3.0'
      })?.count,
    ).toBe(1)
  })

  it('keeps the group newest when an older record changes without a new date', async () => {
    const older = randomUUID()
    const newest = randomUUID()

    await generations.saveGeneration(
      videoRecord({ id: older, createdAt: '2026-01-01T00:00:00.000Z', title: 'Wan 3.0' }),
    )

    await generations.saveGeneration(
      videoRecord({ id: newest, createdAt: '2026-01-02T00:00:00.000Z', title: 'Wan 3.0' }),
    )

    await facets.getHistoryFacets('video')

    await generations.saveGeneration(
      videoRecord({ id: older, createdAt: '2026-01-01T00:00:00.000Z', title: 'Old Wan' }),
    )

    const result = await facets.getHistoryFacets('video')

    const wan = result.models.find((model) => {
      return model.presetId === 'wan-3.0'
    })

    expect(wan).toMatchObject({
      count: 2,
      lastAt: '2026-01-02T00:00:00.000Z',
      title: 'Wan 3.0',
    })
  })

  it('reads only the changed record after the initial load', async () => {
    const seeded = randomUUID()

    await generations.saveGeneration(videoRecord({ id: seeded }))
    await facets.getHistoryFacets('video')

    const list = vi.mocked(generations.listGenerations)
    const get = vi.mocked(generations.getGeneration)

    list.mockClear()
    get.mockClear()

    const created = randomUUID()

    await generations.saveGeneration(
      videoRecord({
        id: created,
        createdAt: '2026-02-01T00:00:00.000Z',
        presetId: 'seedance-2.0',
        title: 'Seedance 2.0',
      }),
    )

    const afterCreate = await facets.getHistoryFacets('video')

    expect(list).not.toHaveBeenCalled()
    expect(get).toHaveBeenCalledWith(created)

    expect(
      afterCreate.models.find((model) => {
        return model.presetId === 'seedance-2.0'
      })?.count,
    ).toBe(1)

    get.mockClear()

    await generations.saveGeneration(
      videoRecord({
        id: created,
        createdAt: '2026-03-01T00:00:00.000Z',
        presetId: 'seedance-2.0',
        title: 'Renamed Seedance',
      }),
    )

    const afterUpdate = await facets.getHistoryFacets('video')

    expect(list).not.toHaveBeenCalled()
    expect(get).toHaveBeenCalledWith(created)

    expect(
      afterUpdate.models.find((model) => {
        return model.presetId === 'seedance-2.0'
      })?.title,
    ).toBe('Renamed Seedance')

    get.mockClear()

    await generations.deleteGenerationFiles(created)

    const afterDelete = await facets.getHistoryFacets('video')

    expect(list).not.toHaveBeenCalled()
    expect(get).not.toHaveBeenCalled()

    expect(
      afterDelete.models.find((model) => {
        return model.presetId === 'seedance-2.0'
      }),
    ).toBeUndefined()

    expect(afterDelete).toEqual(
      facets.buildHistoryFacets({ kind: 'video', records: await generations.listGenerations() }),
    )
  })

  it('defers aggregation until a reader asks for the facets', async () => {
    await facets.getHistoryFacets('video')

    const get = vi.mocked(generations.getGeneration)

    get.mockClear()

    const sort = vi.spyOn(Array.prototype, 'sort')
    const id = randomUUID()

    await generations.saveGeneration(
      videoRecord({
        id,
        createdAt: '2026-05-01T00:00:00.000Z',
        presetId: 'seedance-2.0',
        title: 'Seedance 2.0',
      }),
    )

    await new Promise((resolve) => {
      setTimeout(resolve, 50)
    })

    expect(get).toHaveBeenCalledWith(id)
    expect(sort).not.toHaveBeenCalled()

    sort.mockRestore()

    const result = await facets.getHistoryFacets('video')

    expect(
      result.models.find((model) => {
        return model.presetId === 'seedance-2.0'
      })?.count,
    ).toBe(1)

    expect(result).toEqual(
      facets.buildHistoryFacets({ kind: 'video', records: await generations.listGenerations() }),
    )
  })

  it('lists only models that have records, newest first', async () => {
    await generations.saveGeneration(
      videoRecord({ id: randomUUID(), createdAt: '2026-01-01T00:00:00.000Z' }),
    )

    await generations.saveGeneration(
      videoRecord({
        id: randomUUID(),
        createdAt: '2026-02-01T00:00:00.000Z',
        presetId: 'seedance-2.0',
        title: 'Seedance 2.0',
      }),
    )

    await generations.saveGeneration(
      videoRecord({ id: randomUUID(), createdAt: '2026-03-01T00:00:00.000Z' }),
    )

    const result = await facets.getHistoryFacets('video')

    expect(
      result.models.map((model) => {
        return model.presetId
      }),
    ).toEqual(['wan-3.0', 'seedance-2.0'])

    expect(
      result.models.every((model) => {
        return model.count > 0
      }),
    ).toBe(true)
  })

  it('keeps a deleted endpoint model with its badge and count', async () => {
    const source = customSource('Local Wan', 'CU1')

    await generations.saveGeneration(
      videoRecord({
        id: randomUUID(),
        presetId: 'custom.endpoint-1.wan',
        title: 'Local Wan',
        source,
        createdAt: '2026-01-01T00:00:00.000Z',
      }),
    )

    await generations.saveGeneration(
      videoRecord({
        id: randomUUID(),
        presetId: 'custom.endpoint-1.wan',
        title: 'Local Wan',
        source,
        createdAt: '2026-01-02T00:00:00.000Z',
      }),
    )

    const result = await facets.getHistoryFacets('video')

    expect(result.models).toEqual([
      {
        presetId: 'custom.endpoint-1.wan',
        title: 'Local Wan',
        badge: 'CU1',
        count: 2,
        lastAt: '2026-01-02T00:00:00.000Z',
      },
    ])
  })

  it('uses the static preset title for records without a source', async () => {
    await generations.saveGeneration(
      videoRecord({ id: randomUUID(), presetId: 'wan-3.0', title: 'Wan 3.0' }),
    )

    const result = await facets.getHistoryFacets('video')

    expect(result.models[0]).toMatchObject({
      presetId: 'wan-3.0',
      title: 'Wan 3.0',
      badge: null,
    })
  })

  it('takes image resolutions and aspects from records', async () => {
    await images.saveImage(imageRecord({ id: randomUUID(), resolution: '1K', aspectRatio: '1:1' }))
    await images.saveImage(imageRecord({ id: randomUUID(), resolution: null, aspectRatio: '16:9' }))

    const result = await facets.getHistoryFacets('image')

    expect(result.kind).toBe('image')
    expect(result.resolutions).toEqual(['1K'])
    expect(result.aspects).toEqual(['16:9', '1:1'])
  })

  it('rejects an unknown kind and returns the requested facets', async () => {
    const bad = await route.GET(facetsRequest('audio'))

    expect(bad.status).toBe(400)

    const ok = await route.GET(facetsRequest('video'))

    expect(ok.status).toBe(200)

    expect(await ok.json()).toEqual({
      kind: 'video',
      models: [],
      resolutions: [],
      aspects: [],
      origins: [],
    })
  })

  it('reports the tools origin when a tool run created a record', async () => {
    const id = randomUUID()

    await generations.saveGeneration({
      ...videoRecord({ id }),
      origin: { kind: 'tool', tool: 'upscale', options: {} },
    })

    const result = await facets.getHistoryFacets('video')

    expect(result.origins).toEqual(['tools'])
  })
})

function uploadUnit(): UploadItem {
  return {
    id: 'upload-one',
    source: 'file',
    kind: 'video',
    mime: 'video/mp4',
    ext: 'mp4',
    originalName: 'clip.mp4',
    sizeBytes: 1024,
    createdAt: '2026-01-01T00:00:00.000Z',
  }
}

function toolUpload(role: ToolRecord['role'], inputs: ToolRecord['inputs']): GenerationRecord {
  const id = randomUUID()

  const record: ToolRecord = {
    id,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    role,
    engine: 'builtin',
    source: { uploadId: 'upload-one' },
    inputs,
    outputs: [],
    status: 'saving',
    cost: { currency: 'USD', estimatedUsd: 0, actualUsd: null, priceSource: 'mock' },
  }

  const result: EditVersion = {
    id: randomUUID(),
    parentId: null,
    toolId: id,
    file: `${id}.mp4`,
    width: 1280,
    height: 720,
    hasAlpha: false,
    durationSec: 4,
    label: 'Tool result',
    createdAt: '2026-01-01T00:00:00.000Z',
    status: 'completed',
  }

  return uploadGeneration({ record, upload: uploadUnit(), result })
}

describe('tool upload facets', () => {
  it('keeps one facet per tool role and matches the model filter', () => {
    const upscale = toolUpload('upscale_video', { scale: 2 })
    const matting = toolUpload('remove_background_video', { edge: 'soft' })

    const built = facets.buildHistoryFacets({ kind: 'video', records: [upscale, matting] })

    const presetIds = built.models.map((model) => {
      return model.presetId
    })

    const hasOnePerModel = built.models.every((model) => {
      return model.count === 1
    })

    expect(presetIds.sort()).toEqual(['remove_background', 'upscale'])
    expect(hasOnePerModel).toBe(true)
    expect(applyFilters([upscale], { model: 'upscale' })).toHaveLength(1)
    expect(applyFilters([upscale], { model: 'remove_background' })).toHaveLength(0)
    expect(applyFilters([matting], { model: 'remove_background' })).toHaveLength(1)
  })

  it('drops a generation made with a tool model from the model list', async () => {
    const tool = UpaiModelListSchema.parse(pack).data.find((model) => {
      return model.kind === 'video'
    })

    if (isNil(tool)) {
      throw new Error('The tool pack has no video model')
    }

    const endpointId = 'facet-tools'
    const endpointsRepo = await import('@/server/repos/endpoints')
    const endpointCache = await import('@/server/services/endpoint-model-cache')

    await endpointsRepo.applyEndpoints({
      entries: [
        {
          id: endpointId,
          label: 'Tools',
          badge: 'CUF',
          baseUrl: 'http://127.0.0.1:8188',
          enabled: true,
          pricing: { mode: 'model', usd: 0 },
          instanceId: null,
          lastHealth: null,
        },
      ],
    })

    await endpointCache.writeEndpointModels({
      endpointId,
      kind: 'video',
      models: [tool],
    })

    const toolPresetId = `custom.${endpointId}.${tool.id}`

    const record = videoRecord({
      id: randomUUID(),
      presetId: toolPresetId,
      title: tool.name,
      source: customSource(tool.name, 'CUF'),
    })

    await generations.saveGeneration(record)

    const result = await facets.getHistoryFacets('video')

    const presetIds = result.models.map((model) => {
      return model.presetId
    })

    expect(presetIds).not.toContain(toolPresetId)

    const rebuilt = facets.buildHistoryFacets({
      kind: 'video',
      records: [record],
      toolPresetIds: new Set([toolPresetId]),
    })

    expect(rebuilt.models).toHaveLength(0)
  })
})
