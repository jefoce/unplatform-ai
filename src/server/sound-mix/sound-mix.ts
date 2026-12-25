import 'server-only'

import { isNil } from 'lodash-es'

import type { SoundMixPart, SoundMixResult, SoundMixState, SoundTarget } from '@/core/sound-mix/api'
import { isPlainMix, PLAIN_MIX, type SoundMix } from '@/core/sound-mix/mix'

import type { EventRun } from '../editor/event-stream'
import { probeSource } from '../editor/source-probe'
import { HttpError } from '../errors'
import { createLimiter } from '../sync/limiter'
import { withLock } from '../sync/lock'
import { recordMixTarget } from './record-target'
import { splitTarget, withMix } from './render-mix'

/** One at a time, so two saves of the same file can not cross. */
const limiter = createLimiter('soundMix', 1)

/** Waits for a save that is being written, so a page that just cancelled sees how it ended. */
async function pendingWrite(recordId: string): Promise<void> {
  await withLock(recordId, () => {
    return Promise.resolve()
  })
}

/** The mix a file has now. */
export async function soundMixState(target: SoundTarget): Promise<SoundMixState> {
  await pendingWrite(target.recordId)

  const { original, mix } = await recordMixTarget(target)
  const { hasAudio } = await probeSource(original)

  return { hasAudio, mix: mix ?? PLAIN_MIX }
}

interface PartsParams extends EventRun {
  target: SoundTarget
}

/** The split sound for the preview. */
export async function soundMixParts(params: PartsParams): Promise<SoundMixPart[]> {
  const { signal, onProgress } = params

  const parts = await splitTarget({
    target: await recordMixTarget(params.target),
    signal,
    onProgress,
  })

  return parts.map(({ sourceRef, startSec }) => {
    return { sourceRef, startSec }
  })
}

interface SaveParams extends EventRun {
  target: SoundTarget
  mix: SoundMix
}

/**
 * Changes how loud voice, music and effects are, in the same version. It is always made from
 * the original, and full volume for every part brings exactly that file back.
 */
export function saveSoundMix(params: SaveParams): Promise<SoundMixResult> {
  const { mix, signal, onProgress } = params

  return limiter.run(async () => {
    signal.throwIfAborted()

    const target = await recordMixTarget(params.target)

    if (!isPlainMix(mix)) {
      return withMix({ target, mix, signal, onProgress }, (file) => {
        return target.save({ file, mix, signal })
      })
    }

    if (isNil(target.mix)) {
      throw new HttpError(400, 'Nothing to change')
    }

    return target.restore(signal)
  })
}
