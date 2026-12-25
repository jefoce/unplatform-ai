'use client'

import { type ReactNode, useEffect, useRef } from 'react'
import { isNil } from 'lodash-es'
import { useShallow } from 'zustand/react/shallow'

import { cancelGeneration } from '@/features/generator/generate/cancel-generation'
import { useHistoryViewerStore } from '@/features/shared/history-viewer-store'
import { cancelGradeEditor, useIsGrading } from '@/features/tools/grade/grade-editor-store'
import { scheduleViewerVersionClear } from '@/features/viewers/close-viewers'
import { blurThumbUrl } from '@/lib/api/media-urls'
import { cn } from '@/lib/cn'
import { type HistoryItem, isVideoItem } from '@/lib/feed/history-item'
import { posterSrc } from '@/lib/feed/record-media'
import { preloadPosters } from '@/lib/preload-posters'
import { useChainKeys } from '@/lib/use-chain-keys'
import { Modal } from '@/ui/Modal'

import { useSelectionStore } from '../selection/selection-store'
import { HistoryModalBody } from './HistoryModalBody'
import { isSavedItem } from './saved-items'
import { useHistoryNav } from './use-history-nav'

interface HistoryModalProps {
  item: HistoryItem | null
  viewOrder: string[]
  hasMore: boolean
  isLoadingMore: boolean
  onLoadMore: () => void
  toolbar?: (item: HistoryItem) => ReactNode
}

function itemPoster(item: HistoryItem | null): string | undefined {
  if (isNil(item)) {
    return undefined
  }

  if (item.recordKind === 'video') {
    const poster = posterSrc(item.source, 64)

    if (isNil(poster)) {
      return undefined
    }

    return blurThumbUrl(poster)
  }

  if (item.thumbSrc === '') {
    return undefined
  }

  return blurThumbUrl(item.thumbSrc)
}

/** Blurred backdrop: the item thumb when it has one, else its id gradient. */
function stageBackdrop(item: HistoryItem, poster: string | undefined) {
  if (isNil(poster)) {
    return { kind: 'gradient' as const, seed: item.id }
  }

  return { kind: 'image' as const, src: poster }
}

function closeViewer(isNextOpen: boolean): void {
  if (!isNextOpen) {
    useHistoryViewerStore.getState().close()
    scheduleViewerVersionClear()
  }
}

function cancelGradeMode(isNextOpen: boolean): void {
  if (!isNextOpen) {
    cancelGradeEditor()
  }
}

interface RecordToolbarParams {
  item: HistoryItem | null
  render: ((item: HistoryItem) => ReactNode) | undefined
  isSelecting: boolean
}

/** Toolbar node for a saved item, hidden while selecting or unfinished. */
function recordToolbar(params: RecordToolbarParams): ReactNode {
  const { item, render, isSelecting } = params

  if (isSelecting || isNil(render) || isNil(item) || !isSavedItem(item)) {
    return null
  }

  return render(item)
}

/** Viewer state with stable action references. */
function useHistoryViewer() {
  return useHistoryViewerStore(
    useShallow((state) => {
      return { selectedId: state.selectedId, navigate: state.navigate, close: state.close }
    }),
  )
}

/** Centered grid preview: media left, details panel right, item navigation. */
export function HistoryModal(props: HistoryModalProps) {
  const { item, viewOrder, hasMore, isLoadingMore } = props
  const { selectedId, navigate, close } = useHistoryViewer()

  const isSelecting = useSelectionStore((state) => {
    return state.ids.size > 0
  })

  const isOpen = !isNil(selectedId)
  const isGrading = useIsGrading(item?.recordId ?? null)
  const backdropPoster = itemPoster(item)
  const isVideoViewer = !isNil(item) && isVideoItem(item)

  const nav = useHistoryNav({
    selectedId,
    viewOrder,
    hasMore,
    isLoadingMore,
    navigate,
    onLoadMore: props.onLoadMore,
    close,
  })

  const scopeRef = useRef<HTMLDivElement>(null)

  useChainKeys({
    isEnabled: isOpen && !isGrading,
    onPrevious: nav.onPrevious,
    onNext: nav.onNext,
    scopeRef,
  })

  useEffect(() => {
    preloadPosters([backdropPoster])
  }, [backdropPoster])

  // Grade is a second mode of this viewer, so closing leaves the mode first.
  const handleOpenChange = isGrading ? cancelGradeMode : closeViewer

  const handleCancel = () => {
    if (isNil(item) || !isVideoItem(item)) {
      return
    }

    void cancelGeneration(item.source.id)
  }

  return (
    <Modal
      open={isOpen}
      onOpenChange={handleOpenChange}
      label="Item details"
      ignoreOutside={isGrading}
      backdropClassName="bg-scrim"
      showClose
      className={cn(
        'h-[calc(100vh-48px)] max-h-275 w-[calc(100vw-48px)] max-w-450 overflow-hidden glass p-3 linux:bg-page-2',
        isVideoViewer && '[--glass-filter:none]',
      )}
    >
      {!isNil(item) && (
        <HistoryModalBody
          item={item}
          nav={nav}
          scopeRef={scopeRef}
          isGrading={isGrading}
          toolbar={recordToolbar({ item, render: props.toolbar, isSelecting })}
          backdrop={stageBackdrop(item, backdropPoster)}
          onCancel={handleCancel}
        />
      )}
    </Modal>
  )
}
