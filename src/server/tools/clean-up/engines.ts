import 'server-only'

import { isEmpty, isNil } from 'lodash-es'

import { FETCH_TIMEOUTS } from '@/core/constants'
import type { BuiltinModel } from '@/core/models/model-schema'
import type { UpaiModel } from '@/core/protocol/upai'
import type { CustomEndpoint } from '@/core/schemas/custom-endpoint'
import { type CLEAN_UP_ENGINES } from '@/core/tools/clean-up'
import { ModelMissingError } from '@/core/tools/tool-errors'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'

import cleanUpModelsFixture from '../../../../docs/protocol/upai-1/fixtures/tools-models-clean-up.json'
import { isCustomEndpointMockMode } from '../../config/mock-mode'
import { HttpError } from '../../errors'
import { findBuiltinModel } from '../../models/manifest'
import { findModelFilePath, isModelInstalled } from '../../models/store'
import { getEndpointsSync } from '../../providers/custom/endpoint-source'
import { requestHeaders, requestJson } from '../../providers/custom/http'
import { parseUpaiModelList } from '../../providers/custom/upai-model-list'
import { isCleanUpMockMode } from './mock'

const TOOL_MODELS_PATH = '/api/v1/tools/models'

export type CleanUpEngineId = (typeof CLEAN_UP_ENGINES)[number]

interface CleanUpBuiltinOption {
  engine: CleanUpEngineId
  modelId: string
  title: string
  kind: 'migan' | 'lama'
  license: string
  bytesEstimate: number
}

interface CleanUpCustomOption {
  engine: 'custom'
  modelId: string
  endpointId: string
  title: string
}

type CleanUpOption = CleanUpBuiltinOption | CleanUpCustomOption

export interface CleanUpAvailability {
  enabled: boolean
  reason: string | null
}

/**
 * Built-in engines in menu order.
 * The model ids match `scripts/models/sources.json`.
 */
const CLEAN_UP_BUILTIN_OPTIONS = [
  {
    engine: 'fast',
    modelId: 'migan-512',
    title: 'Fast MI-GAN 512 Places2',
    kind: 'migan',
    license: 'MIT',
    bytesEstimate: 28_000_000,
  },
  {
    engine: 'quality',
    modelId: 'lama-fp32',
    title: 'Quality LaMa',
    kind: 'lama',
    license: 'Apache-2.0',
    bytesEstimate: 200_000_000,
  },
] as const satisfies readonly CleanUpBuiltinOption[]

interface CustomCleanUpModelParams {
  endpoint: CustomEndpoint
}

interface CleanUpModelsParams {
  endpoint: CustomEndpoint
  models: readonly UpaiModel[]
}

function cleanUpOptionsOf(params: CleanUpModelsParams): CleanUpCustomOption[] {
  const { endpoint, models } = params

  return models.flatMap((model) => {
    if (model.role !== 'clean_up' || model.kind !== 'image' || model.status !== 'ready') {
      return []
    }

    return [
      {
        engine: 'custom' as const,
        modelId: model.id,
        endpointId: endpoint.id,
        title: model.name,
      },
    ]
  })
}

async function customCleanUpModels(
  params: CustomCleanUpModelParams,
): Promise<CleanUpCustomOption[]> {
  const { endpoint } = params

  try {
    const payload = await requestJson({
      endpoint,
      path: TOOL_MODELS_PATH,
      init: { headers: requestHeaders(false) },
      timeoutMs: FETCH_TIMEOUTS.meta,
    })

    const parsed = parseUpaiModelList(payload)

    if (isNil(parsed)) {
      return []
    }

    return cleanUpOptionsOf({ endpoint, models: parsed.data })
  } catch {
    // One failing endpoint must not hide the tools of the others.
    return []
  }
}

function mockCleanUpModels(params: CustomCleanUpModelParams): CleanUpCustomOption[] {
  const parsed = parseUpaiModelList(cleanUpModelsFixture)

  if (isNil(parsed)) {
    return []
  }

  const { endpoint } = params

  return cleanUpOptionsOf({ endpoint, models: parsed.data })
}

/**
 * Custom clean up engines, listed after the built-ins.
 */
async function customCleanUpEngines(): Promise<CleanUpCustomOption[]> {
  const endpoints = getEndpointsSync().filter((endpoint) => {
    return endpoint.enabled
  })

  if (isCustomEndpointMockMode()) {
    const [endpoint] = endpoints

    if (isNil(endpoint)) {
      return []
    }

    return mockCleanUpModels({ endpoint })
  }

  const lists = await Promise.all(
    endpoints.map((endpoint) => {
      return customCleanUpModels({ endpoint })
    }),
  )

  return lists.flat()
}

function isBuiltinInstalled(model: BuiltinModel): Promise<boolean> {
  if (isCleanUpMockMode()) {
    return Promise.resolve(true)
  }

  return isModelInstalled(model)
}

function optionAvailability(option: CleanUpBuiltinOption): Promise<CleanUpAvailability> {
  const model = findBuiltinModel(option.modelId)

  if (isNil(model)) {
    return Promise.resolve({ enabled: false, reason: 'This Clean up model is not available yet' })
  }

  if (model.role !== 'clean_up') {
    return Promise.resolve({ enabled: false, reason: 'This Clean up model is not available yet' })
  }

  return isBuiltinInstalled(model).then((isInstalled) => {
    if (isInstalled) {
      return { enabled: true, reason: null }
    }

    return { enabled: false, reason: `${option.title} is not installed` }
  })
}

/**
 * Built-in engines whose model is present and installed.
 * An id absent from the manifest is hidden.
 */
async function enabledCleanUpBuiltins(): Promise<CleanUpBuiltinOption[]> {
  const states = await Promise.all(
    CLEAN_UP_BUILTIN_OPTIONS.map((option) => {
      return optionAvailability(option)
    }),
  )

  return CLEAN_UP_BUILTIN_OPTIONS.filter((_, index) => {
    return states[index]?.enabled === true
  })
}

/**
 * Every engine a menu can offer, built-ins first.
 */
export async function listCleanUpEngines(): Promise<CleanUpOption[]> {
  const [builtin, custom] = await Promise.all([enabledCleanUpBuiltins(), customCleanUpEngines()])

  return [...builtin, ...custom]
}

function engineEntryOf(option: CleanUpOption): ToolAvailabilityEntry {
  if (option.engine === 'custom') {
    return {
      role: 'clean_up',
      engine: 'custom',
      endpointId: option.endpointId,
      modelId: option.modelId,
      title: option.title,
      kind: 'image',
      maskMax: 1,
      priceUsd: null,
      tier: null,
      installed: true,
      outdated: false,
      minFreeMemoryMb: null,
      sizeBytes: null,
      toolOptions: [],
      restore: null,
      fps: null,
    }
  }

  return {
    role: 'clean_up',
    engine: 'builtin',
    endpointId: null,
    modelId: option.modelId,
    title: option.title,
    kind: 'image',
    maskMax: 1,
    priceUsd: null,
    tier: option.engine,
    installed: true,
    outdated: false,
    minFreeMemoryMb: null,
    sizeBytes: option.bytesEstimate,
    toolOptions: [],
    restore: null,
    fps: null,
  }
}

/**
 * Clean up engines as availability entries for the editor picker.
 */
export async function listCleanUpToolEntries(): Promise<ToolAvailabilityEntry[]> {
  const options = await listCleanUpEngines()

  return options.map(engineEntryOf)
}

/**
 * Tool availability for the menu. No engine hides the tool.
 */
export async function cleanUpAvailability(): Promise<CleanUpAvailability> {
  if (isCleanUpMockMode()) {
    return { enabled: true, reason: null }
  }

  const [builtin, custom] = await Promise.all([enabledCleanUpBuiltins(), customCleanUpEngines()])

  if (!isEmpty(builtin) || !isEmpty(custom)) {
    return { enabled: true, reason: null }
  }

  const fastReason = await optionAvailability(CLEAN_UP_BUILTIN_OPTIONS[0])

  return {
    enabled: false,
    reason: fastReason.reason ?? 'No Clean up model is installed',
  }
}

interface ResolvedCleanUpBuiltin {
  option: CleanUpBuiltinOption
  model: BuiltinModel
  modelPath: string
}

/**
 * Loads the installed model behind one built-in engine.
 * Throws a 409 with the reason when the engine cannot run.
 */
export async function resolveCleanUpBuiltin(
  engine: CleanUpEngineId,
): Promise<ResolvedCleanUpBuiltin> {
  const option = CLEAN_UP_BUILTIN_OPTIONS.find((candidate) => {
    return candidate.engine === engine
  })

  if (isNil(option)) {
    throw new HttpError(409, 'This Clean up engine is not available')
  }

  const model = findBuiltinModel(option.modelId)

  if (isNil(model)) {
    throw new HttpError(409, 'This Clean up model is not available yet')
  }

  if (!(await isBuiltinInstalled(model))) {
    throw new ModelMissingError([option.modelId])
  }

  return {
    option,
    model,
    modelPath: await findModelFilePath({ model, suffix: '.onnx' }),
  }
}
