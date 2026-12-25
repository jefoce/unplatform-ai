'use client'

import { isNil } from 'lodash-es'

import type { MediaKind } from '@/core/media/media-types'
import type { UploadItem } from '@/core/schemas/upload-item'
import type { ToolModeInput } from '@/core/tools/tool-mode-input'
import { pickerAnchor } from '@/features/media-picker/picker/anchors'
import { pickerGuard, runOutputOnce } from '@/features/media-picker/picker/picker-run'
import {
  openMediaPicker,
  type PickerOutputCandidate,
  type PickResult,
} from '@/features/media-picker/picker/store'
import { getEditStack } from '@/lib/api/edits'

interface ToolInputPickerParams {
  mediaKind: MediaKind
  anchorKey: string
  placement?: 'right' | 'top'
  width?: 'anchor' | 'default'
  onPick: (input: ToolModeInput) => void
}

export function titleForMedia(mediaKind: MediaKind): string {
  if (mediaKind === 'video') {
    return 'Saved video'
  }

  if (mediaKind === 'audio') {
    return 'Saved audio'
  }

  return 'Saved image'
}

interface RecordInputParams {
  candidate: PickerOutputCandidate
  mediaKind: MediaKind
  versionId: string | null
}

function recordInput(params: RecordInputParams): ToolModeInput {
  const { candidate, mediaKind, versionId } = params

  return {
    source: {
      recordKind: candidate.recordKind,
      recordId: candidate.recordId,
      outputId: candidate.outputId ?? undefined,
    },
    title: titleForMedia(mediaKind),
    mediaKind,
    recordId: candidate.recordId,
    versionId,
  }
}

async function coverVersionIdOf(recordId: string): Promise<string | null> {
  const stack = await getEditStack(recordId).catch(() => {
    return null
  })

  return stack?.coverId ?? null
}

interface PickRecordParams {
  candidate: PickerOutputCandidate
  mediaKind: MediaKind
  onPick: (input: ToolModeInput) => void
}

/**
 * Picks a record at the version shown now, so a later cover does not move it.
 */
function pickRecord(params: PickRecordParams): PickResult {
  const { candidate, mediaKind, onPick } = params

  if (!isNil(candidate.versionId)) {
    onPick(recordInput({ candidate, mediaKind, versionId: candidate.versionId }))

    return true
  }

  return runOutputOnce(candidate, async (isCurrent) => {
    const versionId = await coverVersionIdOf(candidate.recordId)

    if (!isCurrent()) {
      return false
    }

    onPick(recordInput({ candidate, mediaKind, versionId }))

    return true
  })
}

export function generationsFor(mediaKind: MediaKind): 'image' | 'video' | 'both' {
  if (mediaKind === 'video') {
    return 'video'
  }

  if (mediaKind === 'audio') {
    return 'both'
  }

  return 'image'
}

interface UploadInputParams {
  item: UploadItem
  mediaKind: MediaKind
}

/**
 * A linked upload is a version of its source record, not a new file.
 * Plain uploads stay a new item.
 */
async function uploadInputOf(params: UploadInputParams): Promise<ToolModeInput> {
  const { item, mediaKind } = params
  const { sourceRecordId, refVersionId } = item

  if (!isNil(sourceRecordId) && (item.kind === 'image' || item.kind === 'video')) {
    const versionId = refVersionId ?? (await coverVersionIdOf(sourceRecordId))
    const imageOutputId = refVersionId ?? null
    const outputId = item.kind === 'image' ? imageOutputId : null

    return recordInput({
      candidate: {
        recordId: sourceRecordId,
        outputId,
        recordKind: item.kind,
        favorite: false,
        versionId: refVersionId ?? undefined,
      },
      mediaKind,
      versionId,
    })
  }

  return {
    source: { uploadId: item.id },
    title: titleForMedia(item.kind),
    mediaKind: item.kind,
    recordId: sourceRecordId ?? null,
    versionId: refVersionId ?? null,
  }
}

/**
 * Input a window paste or drop sets on the active tool, like Replace.
 */
export function toolInputFromUpload(
  item: UploadItem,
  mediaKind: MediaKind,
): Promise<ToolModeInput> {
  return uploadInputOf({ item, mediaKind })
}

/**
 * Opens the picker in single-select mode for one tool input.
 * Picking a saved output or an upload replaces any current input.
 */
export function openToolInputPicker(params: ToolInputPickerParams): void {
  const { mediaKind, anchorKey, placement, width, onPick } = params
  const generations = generationsFor(mediaKind)

  openMediaPicker({
    openerKey: `tool:${anchorKey}`,
    kinds: [mediaKind],
    single: true,
    generations,
    anchor: pickerAnchor(anchorKey),
    placement,
    width,
    mode: {
      kind: 'pick',
      onPick: (item) => {
        const isCurrent = pickerGuard()

        return uploadInputOf({ item, mediaKind }).then((input) => {
          if (!isCurrent()) {
            return false
          }

          onPick(input)

          return true
        })
      },
    },
    output: {
      onPick: (candidate) => {
        return pickRecord({ candidate, mediaKind, onPick })
      },
    },
  })
}
