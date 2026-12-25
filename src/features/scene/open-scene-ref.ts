import { isNil } from 'lodash-es'
import { toast } from 'sonner'

import type { SceneItem } from '@/core/api/scenes'
import type { RecordKind } from '@/core/feed/grid-item'
import { canonicalText, type SceneRef, shotMoment } from '@/core/scene/scene-settings'
import { type SceneSource, useSceneBuilderStore } from '@/features/shared/scene-builder-store'
import { getGeneration } from '@/lib/api/generations'
import { getImage } from '@/lib/api/images'
import { fetchScene } from '@/lib/api/scenes'
import { ApiError } from '@/lib/fetcher'
import { toastError } from '@/lib/notify'

interface SceneRefParams {
  recordId: string
  recordKind: RecordKind
  uploadId: string
}

/** The reference with its whole scene. Lists only carry the hash. */
async function fullRef(params: SceneRefParams): Promise<SceneRef | undefined> {
  const { recordId, recordKind, uploadId } = params

  if (recordKind === 'image') {
    return (await getImage(recordId)).inputsSnapshot?.[uploadId]?.scene
  }

  return (await getGeneration(recordId)).inputsSnapshot[uploadId]?.scene
}

/** The card itself while it is unchanged, otherwise the saved settings as a new scene. */
async function sourceOf(ref: SceneRef | undefined): Promise<SceneSource | null> {
  const settings = ref?.settings

  if (isNil(settings)) {
    return null
  }

  const scene = await cardOf(ref)
  const wanted = canonicalText([settings.document, settings.output])

  if (scene && canonicalText([scene.document, scene.output]) === wanted) {
    return { kind: 'record', scene, at: shotMoment(settings.shot) }
  }

  return { kind: 'settings', settings }
}

async function cardOf(ref: SceneRef | undefined): Promise<SceneItem | null> {
  try {
    return await fetchScene(ref?.sceneId ?? '')
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      return null
    }

    throw error
  }
}

/** Opens the 3D scene a generation used, exactly as it was then. */
export async function openSceneRef(params: SceneRefParams): Promise<void> {
  try {
    const ref = await fullRef(params)
    const source = await sourceOf(ref)

    if (isNil(source)) {
      toast.error('The 3D settings are missing')

      return
    }

    if (source.kind === 'settings') {
      toast('The scene has changed since. This is the version used here')
    }

    useSceneBuilderStore.getState().open({ purpose: 'library', source })
  } catch (error) {
    toastError(error)
  }
}
