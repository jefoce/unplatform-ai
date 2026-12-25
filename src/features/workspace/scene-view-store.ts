'use client'

import { isNil } from 'lodash-es'
import { z } from 'zod'

import type { SceneItem } from '@/core/api/scenes'
import { SCENE_MODES } from '@/core/scene/clip'
import { createViewStore } from '@/lib/create-view-store'
import { STORAGE_KEYS } from '@/lib/storage-keys'

import { IMAGE_VIEWS } from './image-view-store'

const SceneFiltersSchema = z.object({
  favorite: z.boolean().optional(),
  q: z.string().optional(),
  mode: z.enum(SCENE_MODES).optional(),
})

export type SceneFilters = z.infer<typeof SceneFiltersSchema>

export function countSceneFilters(filters: SceneFilters): number {
  const favorite = Number(filters.favorite === true)
  const query = Number(Boolean(filters.q?.trim()))
  const mode = Number(Boolean(filters.mode))

  return favorite + query + mode
}

/** Scenes that pass every filter that is set. */
export function filterScenes(scenes: readonly SceneItem[], filters: SceneFilters): SceneItem[] {
  const query = filters.q?.trim().toLowerCase() ?? ''

  return scenes.filter((scene) => {
    const isLiked = filters.favorite !== true || scene.favorite
    const isKind = isNil(filters.mode) || scene.document.format.mode === filters.mode

    return isLiked && isKind && scene.title.toLowerCase().includes(query)
  })
}

/** Zoom, view and filters of the 3D tab, kept apart from those of Image. */
export const useSceneViewStore = createViewStore<SceneFilters, (typeof IMAGE_VIEWS)[number]>({
  name: STORAGE_KEYS.sceneView,
  version: 1,
  views: IMAGE_VIEWS,
  initialView: 'masonry',
  defaultFilters: {},
  filtersSchema: SceneFiltersSchema,
})
