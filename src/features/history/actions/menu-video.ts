import { isNil } from 'lodash-es'

import type { GenerationRecord } from '@/core/schemas/generation-record'
import type { VideoGridItem } from '@/lib/feed/history-item'
import { videoItem } from '@/lib/feed/video-item'

import type { MenuEntry } from './MoreMenuContent'
import { openVideoEdit } from './open-video-edit'

/**
 * Video whose input Reuse and Regenerate read: the edit on show, or the item itself.
 */
export function inputVideoOf(
  video: VideoGridItem | null,
  inputRecord: GenerationRecord | undefined,
): VideoGridItem | null {
  if (isNil(inputRecord) || isNil(video)) {
    return video
  }

  return videoItem(inputRecord)
}

interface EditVideoActionParams {
  video: VideoGridItem | null
  versionId: string | null
  canEdit: boolean
}

/**
 * Edit entry of the menu, null for a picture or while no model edits videos.
 */
export function editVideoAction(params: EditVideoActionParams): (() => void) | null {
  const { video, versionId, canEdit } = params

  if (isNil(video) || !canEdit) {
    return null
  }

  return () => {
    void openVideoEdit(video.source, versionId ?? undefined)
  }
}

const INPUT_ENTRY_KEYS = ['regenerate', 'reuse']

/**
 * Menu without the entries that read a prompt, while the run behind an edited version is not
 * known.
 */
export function knownInputEntries(
  entries: MenuEntry[],
  isInputUnknown: boolean | undefined,
): MenuEntry[] {
  if (isInputUnknown !== true) {
    return entries
  }

  return entries.filter((entry) => {
    return !INPUT_ENTRY_KEYS.includes(entry.key)
  })
}
