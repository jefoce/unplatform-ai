import 'server-only'

import type { SceneStillQuery } from '@/core/schemas/scene-record'
import type { UploadItem } from '@/core/schemas/upload-item'

import { HttpError } from '../errors'
import { globalState } from '../global-state'
import { encodeSceneClip, type EncodeSceneClipParams } from '../scene/encode-clip'
import { createLimiter } from '../sync/limiter'
import { createFileUpload } from '../uploads/uploads'

/** One clip holds up to 512 MB on disk while it is encoded, so they take turns. */
const limiter = createLimiter('sceneEncode', 1)

/** The one at work and those that wait. More would only pile up requests. */
const MAX_SCENE_ENCODES = 4

const queue = globalState('sceneEncodeQueue', () => {
  return { count: 0 }
})

interface SceneStillParams extends SceneStillQuery {
  bytes: Buffer
}

/** Keeps one picture of a scene. */
export async function storeSceneStill(params: SceneStillParams): Promise<UploadItem> {
  const { bytes, title, hash } = params

  return createFileUpload({ bytes, originalName: `${title}.png`, sceneHash: hash })
}

/** Encodes a clip when it is its turn. The frames are not read before that. */
export async function enqueueSceneRender(params: EncodeSceneClipParams): Promise<UploadItem> {
  if (queue.count >= MAX_SCENE_ENCODES) {
    throw new HttpError(429, 'Other 3D clips are still being saved. Try again in a moment')
  }

  queue.count += 1

  try {
    return await limiter.run(() => {
      // Closed while it was waiting.
      params.signal.throwIfAborted()

      return encodeSceneClip(params)
    })
  } finally {
    queue.count -= 1
  }
}
