import type { SceneSaveResult } from '@/core/api/scenes'
import { CLIP_SIZES, clipFrames, SCENE_CLIP_FPS } from '@/core/scene/clip'
import type { SceneSettings } from '@/core/scene/scene-settings'
import type { UploadItem } from '@/core/schemas/upload-item'
import { createSceneClip, createSceneStill } from '@/lib/api/scene'
import { lookupScene, saveScene } from '@/lib/api/scenes'

import { clipSound } from './scene-sound'
import type { SceneStage } from './scene-stage'
import { refreshScenes } from './use-scenes'

interface MakeRenderParams {
  stage: SceneStage
  settings: SceneSettings
  title: string
  signal: AbortSignal
  onProgress: (done: number) => void
}

/** `hash` names the settings on the server, so the file cannot be saved with others. */
interface MakeFileParams extends MakeRenderParams {
  hash: string
}

function makeStill(params: MakeFileParams, at: number): Promise<UploadItem> {
  const { stage, settings, title, hash, signal } = params
  const size = CLIP_SIZES[settings.document.format.aspect]
  const picture = stage.renderStill({ setup: settings, size, at })

  return createSceneStill({ query: { title, hash }, picture, signal })
}

async function makeClip(params: MakeFileParams): Promise<UploadItem> {
  const { stage, settings, title, hash, signal, onProgress } = params
  const { format } = settings.document
  const size = CLIP_SIZES[format.aspect]
  const clip = { fps: SCENE_CLIP_FPS, frames: clipFrames(format) }

  // First, so a missing voice is known before the long part.
  const sound = await clipSound(settings.document, signal)

  const frames = await stage.renderFrames({
    frames: clip.frames,
    setup: settings,
    size,
    signal,
    onProgress,
  })

  return createSceneClip({
    query: { ...clip, ...size, title, hash },
    frames,
    sound,
    signal,
  })
}

/** The file for these settings: the one that exists, or a new render. */
async function renderOnce(params: MakeRenderParams): Promise<UploadItem> {
  const { settings } = params
  const { upload, hash } = await lookupScene(settings)

  if (upload) {
    return upload
  }

  if (settings.shot.kind === 'still') {
    return makeStill({ ...params, hash }, settings.shot.at)
  }

  return makeClip({ ...params, hash })
}

/** `sceneId` is the card to update. Null makes a new one. */
interface SaveRenderParams extends MakeRenderParams {
  sceneId: string | null
}

/** Renders when needed, and keeps the result with its settings in the 3D history. */
export async function saveRender(params: SaveRenderParams): Promise<SceneSaveResult> {
  const { settings, sceneId, signal } = params
  const upload = await renderOnce(params)

  signal.throwIfAborted()

  const saved = await saveScene({ id: sceneId, title: null, uploadId: upload.id, settings })

  await refreshScenes()

  return saved
}
