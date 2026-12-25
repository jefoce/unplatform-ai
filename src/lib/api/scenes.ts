import type {
  SceneItem,
  SceneListResult,
  SceneLookupResult,
  SceneSaveResult,
} from '@/core/api/scenes'
import type { SceneSettings } from '@/core/scene/scene-settings'
import type { ScenePatch, SceneRecord, SceneSave } from '@/core/schemas/scene-record'
import { SCENES_KEY } from '@/lib/api/swr-keys'
import { apiDelete, apiPatch, apiPost, fetcher } from '@/lib/fetcher'

export function fetchScenes(): Promise<SceneListResult> {
  return fetcher<SceneListResult>(SCENES_KEY)
}

export function fetchScene(id: string): Promise<SceneItem> {
  return fetcher<SceneItem>(`${SCENES_KEY}/${id}`)
}

export function saveScene(save: SceneSave): Promise<SceneSaveResult> {
  return apiPost<SceneSaveResult>(SCENES_KEY, save)
}

export function lookupScene(settings: SceneSettings): Promise<SceneLookupResult> {
  return apiPost<SceneLookupResult>(`${SCENES_KEY}/lookup`, settings)
}

export function patchScene(id: string, patch: ScenePatch): Promise<SceneRecord> {
  return apiPatch<SceneRecord>(`${SCENES_KEY}/${id}`, patch)
}

export function copyScene(id: string): Promise<SceneRecord> {
  return apiPost<SceneRecord>(`${SCENES_KEY}/${id}/copy`)
}

export function deleteScene(id: string): Promise<void> {
  return apiDelete(`${SCENES_KEY}/${id}`)
}
