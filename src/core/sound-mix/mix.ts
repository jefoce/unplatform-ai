import { z } from 'zod'

import { SPLIT_INFO } from '../editor/split-kinds'

/** Voice, music and effects suit any clip. Song parts stay in the timeline. */
export const MIX_SPLIT = 'scene'

export const MIX_PARTS: readonly string[] = SPLIT_INFO[MIX_SPLIT].parts

export const MIX_VOLUME_MAX = 2

const VolumeSchema = z.number().min(0).max(MIX_VOLUME_MAX)

/** One volume per part, in the order of the parts. */
export const SoundMixSchema = z.array(VolumeSchema).length(MIX_PARTS.length)

export type SoundMix = z.infer<typeof SoundMixSchema>

export const PLAIN_MIX: SoundMix = MIX_PARTS.map(() => {
  return 1
})

/** Every part as loud as before, which is the original. */
export function isPlainMix(mix: SoundMix): boolean {
  return mix.every((volume) => {
    return volume === 1
  })
}

/** Set on a version whose sound was mixed. `original` is the ref of the file it was made from. */
export const VersionSoundSchema = z.object({
  original: z.string().min(1),
  mix: SoundMixSchema,
})

export type VersionSound = z.infer<typeof VersionSoundSchema>
