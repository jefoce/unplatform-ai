'use client'

import { clamp } from 'lodash-es'
import useSWR from 'swr'

import { soundPeaks } from '@/core/scene/sound-peaks'

import type { SoundFile } from './open-sound'
import { monoVoice } from './scene-sound'

const PEAKS_PER_SECOND = 24
const LEAST_PEAKS = 40
const MOST_PEAKS = 6000

const NO_PEAKS: readonly number[] = []

interface TrackVoice extends SoundFile {
  length: number
}

/** The shape of a voice for the timeline. Empty until the file is read, or when it is gone. */
export function useVoicePeaks(voice: TrackVoice): readonly number[] {
  const { audioId, mime, length } = voice
  const count = clamp(Math.round(length * PEAKS_PER_SECOND), LEAST_PEAKS, MOST_PEAKS)

  const { data } = useSWR(
    ['scene-voice-peaks', audioId, count],
    async () => {
      return soundPeaks(await monoVoice({ audioId, mime }), count)
    },
    { revalidateOnFocus: false, revalidateIfStale: false, shouldRetryOnError: false },
  )

  return data ?? NO_PEAKS
}
