import { compact, isNil } from 'lodash-es'

import type { SpeechFrames } from '@/core/scene/speech'
import type { VoiceLine } from '@/core/scene/voice-line'
import type { SceneRenderQuery, SceneStillQuery } from '@/core/schemas/scene-record'
import type { UploadItem } from '@/core/schemas/upload-item'
import { apiRequest } from '@/lib/fetcher'

import { withQuery } from './query'

interface CreateSceneClipParams {
  query: Omit<SceneRenderQuery, 'sound'>
  frames: Blob[]

  /** A WAV file as long as the clip, or null for a silent one. */
  sound: Blob | null
  signal: AbortSignal
}

/** Four little-endian bytes with the size of the part that follows. */
function lengthPrefix(frame: Blob): ArrayBuffer {
  const bytes = new ArrayBuffer(4)

  new DataView(bytes).setUint32(0, frame.size, true)

  return bytes
}

/** Sends JPEG frames and the sound as one body and gets the encoded clip back as an upload. */
export function createSceneClip(params: CreateSceneClipParams): Promise<UploadItem> {
  const { query, frames, sound, signal } = params
  const search = { ...query, sound: !isNil(sound) }
  const parts = compact([...frames, sound])

  return apiRequest<UploadItem>(withQuery('/api/scene/renders', search), {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: new Blob(
      parts.flatMap((part) => {
        return [lengthPrefix(part), part]
      }),
    ),
    signal,
  })
}

interface CreateSceneStillParams {
  query: SceneStillQuery
  picture: Blob
  signal: AbortSignal
}

/** Stores one PNG picture of a scene. */
export function createSceneStill(params: CreateSceneStillParams): Promise<UploadItem> {
  const { query, picture, signal } = params

  return apiRequest<UploadItem>(withQuery('/api/scene/stills', { ...query }), {
    method: 'POST',
    headers: { 'Content-Type': 'image/png' },
    body: picture,
    signal,
  })
}

/** Mouth movement for mono float samples at 16 kHz, made on this computer. */
export function createSpeech(samples: Float32Array<ArrayBuffer>): Promise<SpeechFrames> {
  return apiRequest<SpeechFrames>('/api/scene/speech', {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: samples,
  })
}

/** Speaks a typed line on this computer. The voice comes back as an upload. */
export function createVoice(line: VoiceLine): Promise<UploadItem> {
  return apiRequest<UploadItem>('/api/scene/voice', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(line),
  })
}
