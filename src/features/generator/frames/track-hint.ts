import { isNil } from 'lodash-es'

import { formatMediaDuration } from '@/lib/format'

/** Shorter than this the end of a track is not worth a word. */
const TOLERANCE_SEC = 1

/** What happens to a track that is not as long as the clip. */
export function trackHint(trackSec: number | undefined, clipSec: number): string {
  if (isNil(trackSec)) {
    return 'the clip follows it'
  }

  if (trackSec > clipSec) {
    return `only the first ${clipSec} s are used`
  }

  if (clipSec - trackSec >= TOLERANCE_SEC) {
    return `silent after ${formatMediaDuration(trackSec, true)}`
  }

  return 'the clip follows it'
}
