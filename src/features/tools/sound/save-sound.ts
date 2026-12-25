'use client'

import { isNil } from 'lodash-es'
import { toast } from 'sonner'
import type { ScopedMutator } from 'swr'

import type { SoundTarget } from '@/core/sound-mix/api'
import { isPlainMix, type SoundMix } from '@/core/sound-mix/mix'
import { saveSoundMix } from '@/lib/api/sound-mix'
import { editStackKey } from '@/lib/api/swr-keys'
import { refreshHistoryFeeds } from '@/lib/history-feed-refresh'

import { runSoundJob } from './run-sound-job'

export const SOUND_MIX_KEY = 'sound-mix'

function isChangedKey(key: unknown): boolean {
  return Array.isArray(key) && key[0] === SOUND_MIX_KEY
}

function savedText(mix: SoundMix): string {
  if (isPlainMix(mix)) {
    return 'The original sound is back'
  }

  return 'Saved in this version'
}

interface SaveSoundParams {
  target: SoundTarget
  mix: SoundMix
  mutate: ScopedMutator
}

/** Saves the mix and refreshes every place that plays the file. */
export async function saveSound(params: SaveSoundParams): Promise<void> {
  const { target, mix, mutate } = params

  const result = await runSoundJob({
    target,
    label: 'Saving',
    failText: 'The sound was not saved',
    run: (request) => {
      return saveSoundMix({ target, mix, ...request })
    },
  })

  // Also after a cancel or an error: the server may have been past the point of no return.
  await mutate(isChangedKey)
  await Promise.all([mutate(editStackKey(target.recordId)), refreshHistoryFeeds()])

  if (isNil(result)) {
    return
  }

  toast.success(savedText(mix))

  if (!result.isComplete) {
    toast.info('A reference to this video may keep the earlier sound until the app restarts')
  }
}
