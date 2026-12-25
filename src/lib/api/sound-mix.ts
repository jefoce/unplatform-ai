import { z } from 'zod'

import {
  type SoundMixPart,
  SoundMixPartSchema,
  type SoundMixResult,
  SoundMixResultSchema,
  type SoundMixState,
  SoundMixStateSchema,
  type SoundTarget,
} from '@/core/sound-mix/api'
import type { SoundMix } from '@/core/sound-mix/mix'
import { chunkRange } from '@/core/sound-mix/preview-chunks'
import { apiPost } from '@/lib/fetcher'

import { mediaUrl } from './media-urls'
import { type ProgressRequest, readProgressJob } from './progress-job'

const SOUND_MIX_URL = '/api/sound-mix'

export async function fetchSoundMix(target: SoundTarget): Promise<SoundMixState> {
  return SoundMixStateSchema.parse(await apiPost<unknown>(`${SOUND_MIX_URL}/state`, target))
}

interface PartsRequest extends ProgressRequest {
  target: SoundTarget
}

/** Splits the sound of a file, or finds the parts of an earlier split. */
export async function fetchSoundMixParts(request: PartsRequest): Promise<SoundMixPart[]> {
  const { target, signal } = request

  const response = await fetch(`${SOUND_MIX_URL}/parts`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(target),
    signal,
  })

  return z.array(SoundMixPartSchema).parse(await readProgressJob(response, request))
}

/** Two seconds of one part as plain samples. Empty after its end. */
export async function fetchPartChunk(part: SoundMixPart, chunk: number): Promise<ArrayBuffer> {
  const { sourceRef, startSec } = part
  const headers = { range: chunkRange(chunk, startSec) }
  const response = await fetch(mediaUrl(sourceRef), { headers, cache: 'no-store' })

  // The range starts after the last sample.
  if (response.status === 416) {
    return new ArrayBuffer(0)
  }

  if (response.status !== 206) {
    throw new Error('Could not load the sound')
  }

  return response.arrayBuffer()
}

interface SaveRequest extends ProgressRequest {
  target: SoundTarget
  mix: SoundMix
}

/** Mixes and saves the sound of one file. Aborting the request stops the work. */
export async function saveSoundMix(request: SaveRequest): Promise<SoundMixResult> {
  const { target, mix, signal } = request

  const response = await fetch(SOUND_MIX_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ target, mix }),
    signal,
  })

  return SoundMixResultSchema.parse(await readProgressJob(response, request))
}
