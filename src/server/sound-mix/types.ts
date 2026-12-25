import 'server-only'

import type { SoundMixResult } from '@/core/sound-mix/api'
import type { SoundMix } from '@/core/sound-mix/mix'

export interface MixedFile {
  file: string
  mix: SoundMix
  signal: AbortSignal
}

/** One video whose sound can be mixed. It is always mixed from `original`, an absolute path. */
export interface MixTarget {
  original: string
  name: string

  /** Mix that is saved now. Null while the file is the original. */
  mix: SoundMix | null
  save: (mixed: MixedFile) => Promise<SoundMixResult>

  /** Puts the original back in its place. */
  restore: (signal: AbortSignal) => Promise<SoundMixResult>
}
