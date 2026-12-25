import { isNil } from 'lodash-es'

import type { SceneItem } from '@/core/api/scenes'
import { CLIP_SIZES } from '@/core/scene/clip'
import type { SceneRecord, SceneRender } from '@/core/schemas/scene-record'
import {
  type ScenePurpose,
  type SceneRequest,
  useSceneBuilderStore,
} from '@/features/shared/scene-builder-store'
import { sendUploadToTimeline } from '@/features/shared/timeline-handoff'
import { setWorkspaceTab } from '@/features/shared/use-workspace-tab'
import { copyScene, deleteScene, patchScene } from '@/lib/api/scenes'
import { fetchUploads } from '@/lib/api/uploads'
import { toastError } from '@/lib/notify'
import { confirmAction } from '@/ui/confirm'

import { removeCardDrafts } from './scene-drafts'
import { attachRender } from './use-scene-render'
import { refreshScenes } from './use-scenes'

/** The file of the scene as it is now. Missing after a change that was only saved as a frame. */
function currentRender(scene: SceneItem): SceneRender | undefined {
  return scene.renders.find((render) => {
    return render.uploadId === scene.currentUploadId
  })
}

/** What the card shows: itself, or the newest picture taken from it. */
export function coverRender(scene: SceneItem): SceneRender | undefined {
  return currentRender(scene) ?? scene.renders[0]
}

/** Width by height of the picture on the card. */
export function sceneAspect(scene: SceneRecord): number {
  const { width, height } = CLIP_SIZES[scene.document.format.aspect]

  return width / height
}

export function openScene(scene: SceneRecord, purpose: ScenePurpose = 'library'): void {
  useSceneBuilderStore.getState().open({ purpose, source: { kind: 'record', scene } })
}

/**
 * Sends the finished file to a prompt or the timeline. An image prompt cannot take a clip, so an
 * animated scene opens first to pick the frame. So does a scene that changed since
 * its last clip, because the old clip would show something else.
 */
export async function sendScene(
  scene: SceneItem,
  purpose: Exclude<ScenePurpose, 'library'>,
): Promise<void> {
  const render = currentRender(scene)
  const isClip = render?.kind === 'video'

  if (purpose === 'timeline' && !isNil(render)) {
    const reopen: SceneRequest = { purpose, source: { kind: 'record', scene } }

    sendUploadToTimeline({ uploadId: render.uploadId, label: scene.title, reopen })

    return
  }

  setWorkspaceTab(purpose)

  if (isNil(render) || (purpose === 'image' && isClip)) {
    openScene(scene, purpose)

    return
  }

  try {
    const [upload] = await fetchUploads({ ids: [render.uploadId] })

    // The file was deleted. Opening the scene makes it again.
    if (isNil(upload) || upload.missing === true) {
      openScene(scene, purpose)

      return
    }

    await attachRender(purpose, upload)
  } catch (error) {
    toastError(error)
  }
}

export async function renameScene(scene: SceneRecord, title: string): Promise<void> {
  try {
    await patchScene(scene.id, { title })
    await refreshScenes()
  } catch (error) {
    toastError(error)
  }
}

export async function toggleSceneFavorite(scene: SceneRecord): Promise<void> {
  try {
    await patchScene(scene.id, { favorite: !scene.favorite })
    await refreshScenes()
  } catch (error) {
    toastError(error)
  }
}

/** A second card with the same scene, to change without touching the first. */
export async function duplicateScene(scene: SceneRecord): Promise<void> {
  try {
    await copyScene(scene.id)
    await refreshScenes()
  } catch (error) {
    toastError(error)
  }
}

export async function removeScene(scene: SceneRecord): Promise<void> {
  const isConfirmed = await confirmAction({
    title: `Delete ${scene.title}?`,
    message: 'Videos and images made with it keep their own copy of its settings.',
    confirmLabel: 'Delete',
    cancelLabel: 'Cancel',
    tone: 'danger',
  })

  if (!isConfirmed) {
    return
  }

  try {
    await deleteScene(scene.id)
    await removeCardDrafts(scene.id)
    await refreshScenes()
  } catch (error) {
    toastError(error)
  }
}
