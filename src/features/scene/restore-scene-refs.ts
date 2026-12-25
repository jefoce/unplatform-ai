import { isEmpty, isNil } from 'lodash-es'
import { toast } from 'sonner'

import { CLIP_SIZES } from '@/core/scene/clip'
import { SCENE_LOOK_VERSION, type SceneRef, type SceneSettings } from '@/core/scene/scene-settings'
import type { InputSnapshot } from '@/core/schemas/generation-record'
import type { UploadItem } from '@/core/schemas/upload-item'
import { lookupScene } from '@/lib/api/scenes'
import { confirmAction } from '@/ui/confirm'

import { saveRender } from './scene-output'
import { CHARACTER_URL, SceneStage } from './scene-stage'

/** Draws a scene without showing it, and gives the graphics memory back after. */
async function renderHidden(settings: SceneSettings): Promise<UploadItem> {
  const canvas = document.createElement('canvas')
  const stage = await SceneStage.create(canvas, CHARACTER_URL)

  try {
    stage.resize(CLIP_SIZES[settings.document.format.aspect])

    const { upload } = await saveRender({
      stage,
      settings,
      sceneId: null,
      title: 'Restored scene',
      signal: new AbortController().signal,
      onProgress: () => {},
    })

    return upload
  } finally {
    stage.dispose()
  }
}

/** Drawn by an older version of the app, so the same scene comes out a little different now. */
async function acceptNewLook(): Promise<void> {
  const isAccepted = await confirmAction({
    title: 'Make this 3D reference again?',
    message:
      'Its file was deleted, and 3D people look different since the app was updated. The new file will not match the old one exactly.',
    confirmLabel: 'Make it again',
    cancelLabel: 'Cancel',
  })

  if (!isAccepted) {
    throw new Error('Stopped. Nothing was sent')
  }
}

async function restoreOne(ref: SceneRef | undefined): Promise<UploadItem | null> {
  const settings = ref?.settings

  if (isNil(settings)) {
    return null
  }

  const { upload } = await lookupScene(settings)

  if (upload) {
    return upload
  }

  if (settings.look !== SCENE_LOOK_VERSION) {
    await acceptNewLook()
  }

  return renderHidden({ ...settings, look: SCENE_LOOK_VERSION })
}

/** Old upload id to the file that replaces it. */
export type RestoredRefs = Map<string, UploadItem>

/**
 * Brings back 3D references whose files are gone. An equal render is reused by its
 * hash, otherwise the saved settings are rendered again as a new card.
 */
export async function restoreSceneRefs(
  snapshot: InputSnapshot,
  missingIds: readonly string[],
): Promise<RestoredRefs> {
  const restored: RestoredRefs = new Map()

  const lost = missingIds.filter((id) => {
    return !isNil(snapshot[id]?.scene)
  })

  if (isEmpty(lost)) {
    return restored
  }

  const toastId = toast.loading('Making the 3D reference again')

  try {
    // One at a time: each render holds its own graphics context.
    for (const id of lost) {
      const upload = await restoreOne(snapshot[id]?.scene)

      if (upload) {
        restored.set(id, upload)
      }
    }
  } finally {
    toast.dismiss(toastId)
  }

  return restored
}
