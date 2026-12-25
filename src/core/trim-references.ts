import { isNil } from 'lodash-es'

import type { UploadsById } from './api/uploads'
import { MEDIA_KINDS, type MediaKindCounts } from './media/media-types'
import type { VideoPreset } from './presets/video/types'

interface TrimReferencesParams {
  ids: string[]
  preset: VideoPreset
  uploads: UploadsById
}

interface TrimReferencesResult {
  references: string[]
  notes: string[]
}

/** Keep references in order, dropping any past the per-kind limit. */
export function trimReferences(params: TrimReferencesParams): TrimReferencesResult {
  const { ids, preset, uploads } = params
  const counts: MediaKindCounts = { image: 0, video: 0, audio: 0 }
  const removed: MediaKindCounts = { image: 0, video: 0, audio: 0 }

  const references = ids.filter((id) => {
    const kind = uploads[id]?.kind

    if (isNil(kind)) {
      return true
    } // unknown until uploads load, decided later

    if (kind === 'unknown') {
      return true
    }

    if (counts[kind] < preset.references[kind]) {
      counts[kind] += 1

      return true
    }

    removed[kind] += 1

    return false
  })

  const notes = MEDIA_KINDS.filter((kind) => {
    return removed[kind] > 0
  }).map((kind) => {
    const count = removed[kind]
    const suffix = count === 1 ? '' : 's'

    return `Removed ${count} ${kind} reference${suffix}`
  })

  return { references, notes }
}
