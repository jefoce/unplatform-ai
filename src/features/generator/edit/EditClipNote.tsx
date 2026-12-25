'use client'

import { compact, isEmpty, isNil } from 'lodash-es'

import { getPreset } from '@/core/presets'
import { EDIT_NEEDS_REMOTE, type VideoEditFormat } from '@/core/presets/video/edit'
import type { UploadItem } from '@/core/schemas/upload-item'
import { editFormatNote } from '@/core/video-edit/clip-format'
import { openSettings } from '@/features/settings/settings-store'
import { formatSecondsExact } from '@/lib/format'

import { useGeneratorStore } from '../store/store'

interface EditClipNoteProps {
  clip: UploadItem | undefined
  error: string | null
}

function sizeText(clip: UploadItem): string | null {
  if (isNil(clip.width) || isNil(clip.height)) {
    return null
  }

  return `${clip.width}×${clip.height}`
}

function lengthText(clip: UploadItem): string | null {
  if (isNil(clip.durationSec)) {
    return null
  }

  return formatSecondsExact(clip.durationSec)
}

/**
 * Length, size and what the app converts. Empty while the file is missing.
 */
function clipFacts(clip: UploadItem | undefined, format: VideoEditFormat | null): string[] {
  if (isNil(clip) || clip.missing === true) {
    return []
  }

  const facts = [lengthText(clip), sizeText(clip)]

  if (!isNil(clip.width) && !isNil(clip.height)) {
    facts.push(editFormatNote({ width: clip.width, height: clip.height }, format))
  }

  return compact(facts)
}

function handleOpenStorage(): void {
  openSettings('r2')
}

/**
 * Length and size of the clip, what the app converts, and why it cannot be sent.
 */
export function EditClipNote(props: EditClipNoteProps) {
  const { clip, error } = props

  const preset = getPreset(
    useGeneratorStore((state) => {
      return state.presetId
    }),
  )

  const isStorageError = error === EDIT_NEEDS_REMOTE

  const facts = clipFacts(clip, preset.edit?.format ?? null)

  if (isNil(clip) && !isStorageError) {
    return null
  }

  return (
    <div data-edit-note="" className="flex flex-col gap-1 px-2 py-1.5 text-xs text-fg-2">
      {!isEmpty(facts) && <p>{facts.join(' · ')}</p>}
      {!isNil(error) && (
        <p role="status" className="text-amber">
          {error}
          {isStorageError && (
            <button
              type="button"
              onClick={handleOpenStorage}
              className="ml-1.5 underline underline-offset-2 hover:text-fg"
            >
              Set up
            </button>
          )}
        </p>
      )}
    </div>
  )
}
