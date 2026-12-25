'use client'

import { isNil } from 'lodash-es'
import useSWR, { mutate } from 'swr'

import type { CatalogEntry, ModelCatalog } from '@/core/catalog'
import { isNonEmptyString } from '@/core/guards'
import { setRuntimeVideoPresets } from '@/core/presets'
import { isVideoPreset } from '@/core/presets/common/preset-kind'
import { setRuntimeImagePresets } from '@/core/presets/image'
import type { ImagePreset } from '@/core/presets/image/types'
import type { VideoPreset } from '@/core/presets/video/types'
import { fetcher } from '@/lib/fetcher'

import { withQuery } from './query'
import { MODELS_KEY, TOOLS_AVAILABLE_PREFIX } from './swr-keys'

interface RuntimeSplit {
  video: VideoPreset[]
  image: ImagePreset[]
}

function splitPresets(entries: readonly CatalogEntry[]): RuntimeSplit {
  const split: RuntimeSplit = { video: [], image: [] }

  for (const entry of entries) {
    const preset = entry.preset

    if (isNil(preset)) {
      continue
    }

    if (isVideoPreset(preset)) {
      split.video.push(preset)

      continue
    }

    split.image.push(preset)
  }

  return split
}

/**
 * Publishes catalog presets so the shared find helpers see dynamic models.
 * @public
 */
export function registerCatalogPresets(entries: readonly CatalogEntry[]): void {
  const split = splitPresets(entries)

  setRuntimeVideoPresets(split.video)
  setRuntimeImagePresets(split.image)
}

async function fetchCatalog(): Promise<ModelCatalog> {
  const catalog = await fetcher<ModelCatalog>(MODELS_KEY)

  registerCatalogPresets(catalog.entries)

  return catalog
}

export interface CatalogState {
  catalog: ModelCatalog | undefined
  isLoading: boolean
  isValidating: boolean
}

/** Shared catalog read used by the picker groups and the refresh control. */
export function useCatalog(): CatalogState {
  const { data, isLoading, isValidating } = useSWR<ModelCatalog>(MODELS_KEY, fetchCatalog, {
    revalidateOnFocus: false,
  })

  return { catalog: data, isLoading, isValidating }
}

/** One preset's catalog entry, or null while loading or unknown. */
export function useModelEntry(presetId: string): CatalogEntry | null {
  const { catalog } = useCatalog()

  return (
    catalog?.entries.find((entry) => {
      return entry.presetId === presetId
    }) ?? null
  )
}

/** True once the catalog lists a model that edits videos. */
export function useHasEditModels(): boolean {
  const { catalog } = useCatalog()

  return (
    catalog?.entries.some((entry) => {
      return !isNil(entry.edit)
    }) === true
  )
}

interface RefreshCatalogParams {
  isForce?: boolean
}

/** Refetches the catalog and the tool availability, resolving once the entries are registered. */
export async function refreshCatalog(params: RefreshCatalogParams = {}): Promise<ModelCatalog> {
  const { isForce = false } = params
  let force: number | null = null

  if (isForce) {
    force = 1
  }

  const catalog = await fetcher<ModelCatalog>(withQuery(MODELS_KEY, { refresh: 1, force }))

  registerCatalogPresets(catalog.entries)

  await mutate(MODELS_KEY, catalog, { revalidate: false })

  await mutate((key) => {
    return isNonEmptyString(key) && key.startsWith(TOOLS_AVAILABLE_PREFIX)
  })

  return catalog
}
