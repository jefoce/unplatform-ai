'use client'

import type { MediaKind } from '@/core/media/media-types'
import { pickerAnchor } from '@/features/media-picker/picker/anchors'
import { openMediaPicker, type PickerOutputCandidate } from '@/features/media-picker/picker/store'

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

function recordInput(candidate: PickerOutputCandidate, mediaKind: MediaKind): ToolModeInput {
  return {
    source: {
      recordKind: candidate.recordKind,
      recordId: candidate.recordId,
      outputId: candidate.outputId ?? undefined,
    },
    title: titleForMedia(mediaKind),
    mediaKind,
    recordId: candidate.recordId,
    versionId: candidate.versionId ?? null,
  }
}

function generationsFor(mediaKind: MediaKind): 'image' | 'video' | 'both' {
  if (mediaKind === 'video') {
    return 'both'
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
        onPick(recordInput(candidate, mediaKind))
      },
    },
  })
}
