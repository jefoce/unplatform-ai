import 'server-only'

import { isArray, isNil, mergeWith } from 'lodash-es'

import { isOneOf } from '@/core/guards'
import type { UpaiCapabilities, UpaiModel } from '@/core/protocol/upai'
import type { DemoCapabilities, DemoCustomModel } from '@/core/schemas/demo-fixtures'

import { isDemoMode } from '../../config/mock-mode'
import { demoCustomEndpoint } from '../../demo/fixtures'
import type { EndpointSignal, ProviderImageModel, ProviderModel } from '../types'
import { type CustomMockFixtures, customMockFixtures } from './custom-fixtures'
import {
  describeImageModels,
  scaleVideoModels,
  staleMaskAreaModel,
  staleVideoModels,
} from './custom-model-shapes'

const CUSTOM_MOCK_SCENARIOS = ['ready', 'stale', 'invalid', 'unreachable', 'empty'] as const

export type CustomMockScenario = (typeof CUSTOM_MOCK_SCENARIOS)[number]

const MOCK_INSTANCE_PREFIX = 'mock-'

export interface CustomMockCatalog {
  video: readonly UpaiModel[]
  image: readonly UpaiModel[]
  isReachable: boolean
}

export interface CustomMockCatalogParams {
  scenario: CustomMockScenario
}

export interface CustomMockOptions {
  instanceId: string
  scenario?: CustomMockScenario
}

/** Explicit scenario, else the demo instance suffix, else a ready endpoint. */
export function customMockScenario(options: CustomMockOptions): CustomMockScenario {
  return options.scenario ?? customMockScenarioFor(options.instanceId) ?? 'ready'
}

/** Scenario from a demo instance id. Any other instance uses `ready`. */
function customMockScenarioFor(instanceId: string): CustomMockScenario | null {
  if (!instanceId.startsWith(MOCK_INSTANCE_PREFIX)) {
    return null
  }

  const suffix = instanceId.slice(MOCK_INSTANCE_PREFIX.length)

  if (!isOneOf(CUSTOM_MOCK_SCENARIOS, suffix)) {
    return null
  }

  return suffix
}

/** Fixture models plus the synthetic stale and invalid entries. */
export function customMockCatalog(params: CustomMockCatalogParams): CustomMockCatalog {
  const { scenario } = params
  const fixtures = customMockFixtures()

  if (isDemoMode()) {
    return demoCatalog(fixtures)
  }

  if (scenario === 'empty') {
    return { video: [], image: [], isReachable: true }
  }

  const video = scaleVideoModels(fixtures.videoModels)
  let image = fixtures.imageModels

  if (scenario === 'ready') {
    image = describeImageModels(image)
  }

  if (scenario === 'unreachable') {
    return { video, image, isReachable: false }
  }

  if (scenario === 'stale') {
    return {
      video: staleVideoModels(video),
      image: staleMaskAreaModel(image),
      isReachable: true,
    }
  }

  if (scenario === 'invalid') {
    return { video, image: [...image, ...fixtures.invalidModels], isReachable: true }
  }

  return { video, image, isReachable: true }
}

/**
 * Demo catalog is exactly the fixture models.
 * Each fixture model is a ready clone of the protocol base for its kind.
 */
function demoCatalog(fixtures: CustomMockFixtures): CustomMockCatalog {
  const endpoint = demoCustomEndpoint()

  if (isNil(endpoint)) {
    return { video: [], image: [], isReachable: true }
  }

  const [videoBase] = fixtures.videoModels
  const [imageBase] = describeImageModels(fixtures.imageModels)

  const video = endpoint.models.filter((model) => {
    return model.kind === 'video'
  })

  const image = endpoint.models.filter((model) => {
    return model.kind === 'image'
  })

  return {
    video: demoModels(videoBase, video),
    image: demoModels(imageBase, image),
    isReachable: true,
  }
}

const replaceArray = (objValue: unknown, srcValue: unknown): unknown => {
  if (isArray(srcValue)) {
    return srcValue
  }

  return undefined
}

/**
 * Demo capabilities merged over the base clone.
 * Nested objects merge per field, arrays replace.
 */
function demoCapabilities(
  base: UpaiCapabilities,
  override: DemoCapabilities | undefined,
): UpaiCapabilities {
  if (isNil(override)) {
    return base
  }

  return mergeWith({}, base, override, replaceArray)
}

export function demoModels(
  base: UpaiModel | undefined,
  models: readonly DemoCustomModel[],
): UpaiModel[] {
  if (isNil(base)) {
    return []
  }

  return models.map((model) => {
    return {
      ...base,
      id: model.presetId,
      name: model.title,
      kind: model.kind,
      description: '',
      status: 'ready',
      status_reason: null,
      capabilities: demoCapabilities(base.capabilities, model.capabilities),
    }
  })
}

export function toProviderVideoModel(model: UpaiModel): ProviderModel {
  const caps = model.capabilities

  return {
    modelId: model.id,
    durations: durationValues(caps),
    resolutions: caps.resolutions,
    aspectRatios: caps.aspect_ratios,
    frameImages: frameImages(caps),
    generatesAudio: caps.audio_output ?? null,
    hasSeed: caps.seed,
    tasks: null,
  }
}

export function toProviderImageModel(model: UpaiModel): ProviderImageModel {
  const caps = model.capabilities

  return {
    modelId: model.id,
    resolutions: caps.resolutions,
    aspectRatios: caps.aspect_ratios,
    qualities: null,
    backgrounds: null,
    maxN: caps.count?.max ?? null,
    referenceMax: caps.references.image.max,
    hasSeed: caps.seed,
  }
}

function durationValues(caps: UpaiCapabilities): readonly number[] | null {
  const duration = caps.duration

  if (isNil(duration)) {
    return null
  }

  let step = 1

  if (duration.step > 1) {
    step = Math.floor(duration.step)
  }

  const count = Math.floor((duration.max - duration.min) / step) + 1

  return Array.from({ length: Math.max(0, count) }, (_, index) => {
    return duration.min + index * step
  })
}

function frameImages(caps: UpaiCapabilities): readonly string[] | null {
  const frames = caps.frames

  if (isNil(frames) || !frames.start) {
    return null
  }

  if (frames.end) {
    return ['first_frame', 'last_frame']
  }

  return ['first_frame']
}

export interface CustomMockEndpointSignalParams {
  catalog: CustomMockCatalog
  modelId: string
}

export function customMockEndpointSignal(params: CustomMockEndpointSignalParams): EndpointSignal {
  const { catalog, modelId } = params

  if (!catalog.isReachable) {
    return { state: 'unknown', reason: 'ComfyUI is not reachable.' }
  }

  const isPresent = [...catalog.video, ...catalog.image].some((model) => {
    return model.id === modelId
  })

  if (isPresent) {
    return { state: 'present', reason: null }
  }

  return { state: 'not_found', reason: null }
}
