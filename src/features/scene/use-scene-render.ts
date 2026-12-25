'use client'

import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'

import type { SceneShot } from '@/core/scene/scene-settings'
import type { UploadItem } from '@/core/schemas/upload-item'
import { applyUploadReference } from '@/features/generator/media-actions'
import { useGeneratorStore } from '@/features/generator/store/store'
import { applyImageDraftReference } from '@/features/image-generator/media-actions'
import type { ScenePurpose } from '@/features/shared/scene-builder-store'
import { sendUploadToTimeline } from '@/features/shared/timeline-handoff'
import { toastError } from '@/lib/notify'

import { saveRender } from './scene-output'
import { currentSettings, markSaved } from './scene-session'
import type { SceneStage } from './scene-stage'
import { useSceneStore } from './scene-store'

/** Longest file name the clip route takes. */
const MAX_FILE_TITLE = 60

interface SaveParams {
  stage: SceneStage
  shot: SceneShot

  /** Makes a new card instead of updating the open one. */
  isCopy: boolean
}

interface SceneRender {
  isRendering: boolean
  done: number
  save: (params: SaveParams) => Promise<void>
}

/** Puts a file made in 3D where it is needed. False when the prompt of a tab does not take it. */
export async function attachRender(purpose: ScenePurpose, upload: UploadItem): Promise<boolean> {
  if (purpose === 'image') {
    return (await applyImageDraftReference(upload)) === 'added'
  }

  if (purpose === 'video') {
    const isAttached = applyUploadReference(upload) === 'added'

    if (isAttached) {
      useGeneratorStore.getState().setTab('references')
    }

    return isAttached
  }

  if (purpose === 'timeline') {
    const label = upload.originalName.replace(/\.[^.]+$/, '')

    sendUploadToTimeline({ uploadId: upload.id, label })

    return true
  }

  toast.success('Saved in 3D')

  return true
}

/** Renders, keeps the scene in the 3D history and attaches the file. Closing cancels. */
export function useSceneRender(purpose: ScenePurpose, onSaved: () => void): SceneRender {
  const abortRef = useRef<AbortController | null>(null)
  const [isRendering, setIsRendering] = useState(false)
  const [done, setDone] = useState(0)

  useEffect(() => {
    return () => {
      abortRef.current?.abort()
    }
  }, [])

  const save = async (params: SaveParams): Promise<void> => {
    const { stage, shot, isCopy } = params
    const { sceneId, title } = useSceneStore.getState()
    const cardId = isCopy ? null : sceneId
    const abort = new AbortController()
    const { signal } = abort

    abortRef.current = abort
    setDone(0)
    setIsRendering(true)

    try {
      const { scene, upload } = await saveRender({
        stage,
        settings: currentSettings(shot),
        sceneId: cardId,
        title: (title ?? '3D scene').slice(0, MAX_FILE_TITLE),
        signal,
        onProgress: setDone,
      })

      // The card is saved either way, but a closed window has no say in what happens next.
      if (signal.aborted) {
        toast.success(`${scene.title} was saved in 3D`)

        return
      }

      markSaved(scene)

      const isAttached = await attachRender(purpose, upload)

      if (isAttached && !signal.aborted) {
        onSaved()
      }
    } catch (error) {
      if (!signal.aborted) {
        toastError(error)
      }
    } finally {
      if (!signal.aborted) {
        setIsRendering(false)
      }
    }
  }

  return { isRendering, done, save }
}
