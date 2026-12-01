'use client'

import { isNil } from 'lodash-es'

import type { MediaKind } from '@/core/media/media-types'
import { pickerAnchor } from '@/features/media-picker/picker/anchors'
import { openMediaPicker, type PickerOutputCandidate } from '@/features/media-picker/picker/store'
import { getEditStack } from '@/lib/api/edits'

import type { ToolModeInput } from './tool-mode-store'

interface ToolInputPickerParams {
  mediaKind: MediaKind
  anchorKey: string
  placement?: 'right' | 'top'
  width?: 'anchor' | 'default'
  onPick: (input: ToolModeInput) => void
}

function titleForMedia(mediaKind: MediaKind): string {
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
function pickRecord(params: PickRecordParams): void {
  const { candidate, mediaKind, onPick } = params

  if (!isNil(candidate.versionId)) {
    onPick(recordInput({ candidate, mediaKind, versionId: candidate.versionId }))

    return
  }

  void coverVersionIdOf(candidate.recordId).then((versionId) => {
    onPick(recordInput({ candidate, mediaKind, versionId }))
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
        onPick({
          source: { uploadId: item.id },
          title: titleForMedia(item.kind),
          mediaKind: item.kind,
          recordId: item.sourceRecordId ?? null,
          versionId: item.refVersionId ?? null,
        })
      },
    },
    output: {
      onPick: (candidate) => {
        pickRecord({ candidate, mediaKind, onPick })
      },
    },
  })
}
