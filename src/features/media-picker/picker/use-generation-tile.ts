'use client'

import { isNil } from 'lodash-es'

import { coverRefVersionId } from '@/core/edits/edit-stack-types'
import type { GridItem } from '@/core/feed/grid-item'
import { isNonEmptyString } from '@/core/guards'
import {
  type ActionKey,
  openPreview,
  type PreviewActions,
  type PreviewItem,
  refreshPreview,
} from '@/features/preview/preview-store'
import { openRecordAtVersion } from '@/lib/open-record-at-version'

import { finishPick } from './picker-run'
import { closeMediaPicker, type PickerOutputCandidate, type PickerOutputMode } from './store'
import { useGenerationVersion } from './use-generation-version'

function candidateOf(item: GridItem, versionId: string | null): PickerOutputCandidate {
  let outputId: string | null = null

  if (item.recordKind === 'image') {
    outputId = item.id
  }

  return {
    recordId: item.recordId,
    outputId,
    recordKind: item.recordKind,
    favorite: item.favorite,
    versionId: versionId ?? undefined,
    coverVersionId: coverRefVersionId(item.cover) ?? undefined,
  }
}

interface BlockedReasonParams {
  item: GridItem
  output: PickerOutputMode | undefined
  versionId: string | null
}

function blockedReason(params: BlockedReasonParams): string | null {
  const { item, output, versionId } = params

  if (!item.canSelect) {
    return 'Not ready yet'
  }

  if (isNil(output)) {
    return 'Not available here'
  }

  return output.canAdd?.(candidateOf(item, versionId)) ?? null
}

function previewItemOf(item: GridItem): PreviewItem {
  const isVideo = item.recordKind === 'video'
  const ext = isVideo ? '.mp4' : '.png'
  const mime = isVideo ? 'video/mp4' : 'image/png'

  return {
    id: item.id,
    source: 'file',
    kind: item.recordKind,
    mime,
    ext,
    originalName: `${item.modelTitle} generation`,
    sizeBytes: 0,
    createdAt: item.createdAt,
    width: item.width ?? undefined,
    height: item.height ?? undefined,
    previewRef: item.previewRef,
  }
}

const NO_IDS: string[] = []

function useNoIds(): string[] {
  return NO_IDS
}

interface TilePreviewActionsParams {
  modeKind: 'pick' | 'toggle'
  isAttached: () => boolean
  blockReason: () => string | null
  onSelect: () => void
}

/**
 * Preview actions run the tile's own select.
 * The preview item has a grid id, never an upload id, so its argument is not used.
 */
function tilePreviewActions(params: TilePreviewActionsParams): PreviewActions {
  const { modeKind, isAttached, blockReason, onSelect } = params

  const run = (): boolean => {
    onSelect()

    return modeKind === 'toggle'
  }

  const available = (): ActionKey[] => {
    if (isAttached()) {
      return ['deselect']
    }

    if (!isNil(blockReason())) {
      return []
    }

    return ['select']
  }

  if (modeKind === 'pick') {
    return { select: run, available }
  }

  return { select: run, deselect: run, isSelected: isAttached, available }
}

interface PreviewGenerationParams {
  item: GridItem
  versionId: string | null
  actions: PreviewActions
}

/**
 * Opens the selected version in the viewer, else the media preview.
 */
function previewGeneration(params: PreviewGenerationParams): void {
  const { item, versionId, actions } = params

  if (!isNil(versionId)) {
    openRecordAtVersion({ recordId: item.recordId, versionId, kind: item.recordKind })
    closeMediaPicker()

    return
  }

  openPreview({ items: [previewItemOf(item)], index: 0, actions, allowUse: false })
}

interface UseGenerationTileParams {
  item: GridItem
  modeKind: 'pick' | 'toggle'
  output?: PickerOutputMode
}

export interface GenerationTileState {
  versionId: string | null
  setVersion: (versionId: string) => void
  isSelected: boolean

  /** Why the tile cannot be used, null when it can. */
  reason: string | null
  onSelect: () => void
  onPreview?: () => void
}

/**
 * Selection, block reason and actions of one generation tile.
 */
export function useGenerationTile(params: UseGenerationTileParams): GenerationTileState {
  const { item, modeKind, output } = params
  const { versionId, setVersion } = useGenerationVersion(item.recordId)
  const candidate = candidateOf(item, versionId)
  const useAttachedIds = output?.selection?.useIds ?? useNoIds

  // The ids only trigger the render. The live read below matches record, output and version.
  useAttachedIds()

  const isAttached = (): boolean => {
    return !isNil(output?.selection?.attachedId(candidate))
  }

  const blockReason = (): string | null => {
    return blockedReason({ item, output, versionId })
  }

  const handleSelect = (): void => {
    if (isNil(output)) {
      return
    }

    if (modeKind === 'toggle') {
      // The open preview reads the selection again once the link is attached.
      void Promise.resolve(output.onToggle?.(candidate)).then(refreshPreview)

      return
    }

    finishPick(output.onPick?.(candidate))
  }

  const handlePreview = (): void => {
    previewGeneration({
      item,
      versionId,
      actions: tilePreviewActions({ modeKind, isAttached, blockReason, onSelect: handleSelect }),
    })
  }

  const isSelected = isAttached()
  let reason: string | null = null

  // An attached tile can always be deselected, also at the limit.
  if (!isSelected) {
    reason = blockReason()
  }

  const hasPreview = isNonEmptyString(item.previewRef)
  const onPreview = hasPreview ? handlePreview : undefined

  return { versionId, setVersion, isSelected, reason, onSelect: handleSelect, onPreview }
}
