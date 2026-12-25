import 'server-only'

import { isNil } from 'lodash-es'

import { presetIdFor } from '@/core/presets/custom'
import type { UpaiModel, UpaiSkippedModel } from '@/core/protocol/upai'
import { type CustomEndpoint } from '@/core/schemas/custom-endpoint'
import { isToolModel } from '@/core/tools/tool-types'

import { isCustomEndpointMockMode } from '../config/mock-mode'
import { readJson, removeFile, writeJsonAtomic } from '../fs/json-file'
import { globalState } from '../global-state'
import { withMlxEndpoint } from '../mlx/system-endpoint'
import { getEndpointSync } from '../providers/custom/endpoint-source'
import { customMockCatalogForInstance, customMockInstances } from '../providers/mock/custom-mock'
import { endpointModelsFile, listEndpoints } from '../repos/endpoints'
import { withLock } from '../sync/lock'
import {
  type EndpointModelCache,
  type EndpointModelCacheFile,
  EndpointModelCacheSchema,
  type EndpointModelKind,
  isSafeEndpointId,
  nextCacheFile,
  presentCache,
} from './endpoint-model-file'

interface CacheState {
  files: Map<string, EndpointModelCacheFile | null>
  unreachable: Set<string>
}

interface WriteEndpointModelsParams {
  endpointId: string
  kind: EndpointModelKind
  models: readonly UpaiModel[]
  skipped?: readonly UpaiSkippedModel[]
}

const state = globalState<CacheState>('endpointModelCache', () => {
  return { files: new Map(), unreachable: new Set() }
})

/** Enabled endpoints only, read through the endpoint repo. */
export async function listEnabledCustomEndpoints(): Promise<CustomEndpoint[]> {
  const endpoints = withMlxEndpoint(await listEndpoints())

  const enabled = endpoints.filter((endpoint) => {
    return endpoint.enabled && isSafeEndpointId(endpoint.id)
  })

  const enabledIds = new Set(
    enabled.map((endpoint) => {
      return endpoint.id
    }),
  )

  for (const endpointId of Array.from(state.files.keys())) {
    if (!enabledIds.has(endpointId)) {
      state.files.delete(endpointId)
    }
  }

  return enabled
}

/** Raw cached models, with expired missing entries dropped. */
export async function readEndpointModels(endpointId: string): Promise<EndpointModelCache | null> {
  const file = await readCacheFile(endpointId)

  return presentCache(file)
}

/**
 * Preset ids of every tool-role model.
 * Reads every endpoint cache, enabled or not.
 */
export async function toolModelPresetIds(): Promise<Set<string>> {
  const ids = new Set<string>()

  // Mock models are synthesized, so they never reach the persisted cache.
  if (isCustomEndpointMockMode()) {
    for (const instance of customMockInstances()) {
      const catalog = customMockCatalogForInstance(instance.id)
      const modelIds = toolModelIds([...catalog.video, ...catalog.image])

      for (const modelId of modelIds) {
        ids.add(presetIdFor(instance.id, modelId))
      }
    }

    return ids
  }

  const endpoints = (await listEndpoints()).filter((endpoint) => {
    return isSafeEndpointId(endpoint.id)
  })

  const caches = await Promise.all(
    endpoints.map((endpoint) => {
      return readEndpointModels(endpoint.id)
    }),
  )

  for (const [index, endpoint] of endpoints.entries()) {
    const cache = caches[index]

    if (isNil(cache)) {
      continue
    }

    const modelIds = toolModelIds([...cache.video, ...cache.image])

    for (const modelId of modelIds) {
      ids.add(presetIdFor(endpoint.id, modelId))
    }
  }

  return ids
}

function toolModelIds(models: readonly UpaiModel[]): string[] {
  return models.filter(isToolModel).map((model) => {
    return model.id
  })
}

export async function writeEndpointModels(params: WriteEndpointModelsParams): Promise<void> {
  const { endpointId, kind, models, skipped = [] } = params

  if (!isSafeEndpointId(endpointId)) {
    throw new Error(`Invalid endpoint id: ${endpointId}`)
  }

  await withLock(`endpoint-models:${endpointId}`, async () => {
    if (isNil(getEndpointSync(endpointId))) {
      return
    }

    const nextFile = nextCacheFile({
      previous: await readCacheFile(endpointId),
      kind,
      models,
      skipped,
    })

    await writeJsonAtomic({ file: endpointModelsFile(endpointId), data: nextFile })
    state.files.set(endpointId, nextFile)
    markEndpointReachable(endpointId)
  })
}

export async function removeEndpointModelCache(endpointId: string): Promise<void> {
  if (!isSafeEndpointId(endpointId)) {
    return
  }

  await withLock(`endpoint-models:${endpointId}`, async () => {
    await removeFile(endpointModelsFile(endpointId))
    state.files.delete(endpointId)
    state.unreachable.delete(endpointId)
  })
}

/** Drops memory only. Files stay, so the next read reloads them. */
export function clearEndpointModelCache(): void {
  state.files.clear()
  state.unreachable.clear()
}

export function markEndpointUnreachable(endpointId: string): void {
  state.unreachable.add(endpointId)
}

export function markEndpointReachable(endpointId: string): void {
  state.unreachable.delete(endpointId)
}

export function isEndpointUnreachable(endpointId: string): boolean {
  return state.unreachable.has(endpointId)
}

async function readCacheFile(endpointId: string): Promise<EndpointModelCacheFile | null> {
  if (!isSafeEndpointId(endpointId)) {
    return null
  }

  if (state.files.has(endpointId)) {
    return state.files.get(endpointId) ?? null
  }

  const file = await readJson(endpointModelsFile(endpointId), EndpointModelCacheSchema)

  state.files.set(endpointId, file)

  return file
}
