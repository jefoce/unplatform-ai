'use client'

import { type ReactNode, useEffect, useRef } from 'react'
import { isFunction, isNil } from 'lodash-es'
import { useShallow } from 'zustand/react/shallow'

import { DETAILS_MIN_WIDTH } from '@/core/constants'
import { cancelGeneration } from '@/features/generator/generate/cancel-generation'
import { useHistoryVersionStore } from '@/features/shared/history-version-store'
import { useHistoryViewerStore } from '@/features/shared/history-viewer-store'
import { blurThumbUrl } from '@/lib/api/media-urls'
import { cn } from '@/lib/cn'
import { type HistoryItem, isVideoItem, posterSrc } from '@/lib/feed/output-items'
import { preloadPosters } from '@/lib/preload-posters'
import { useChainKeys } from '@/lib/use-chain-keys'
import { Modal } from '@/ui/Modal'

import { DetailsPanel } from '../details/DetailsPanel'
import { useSelectionStore } from '../selection/selection-store'
import { HistoryModalMedia } from './HistoryModalMedia'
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

const VERSION_CLEAR_IDLE_TIMEOUT_MS = 1_000

let versionClearIdle: number | null = null
let versionClearTimer: number | null = null

function clearVersionsIfClosed(): void {
  versionClearIdle = null
  versionClearTimer = null

  if (isNil(useHistoryViewerStore.getState().selectedId)) {
    useHistoryVersionStore.getState().clear()
  }
}

function scheduleVersionClear(): void {
  if (!isNil(versionClearIdle) && isFunction(window.cancelIdleCallback)) {
    window.cancelIdleCallback(versionClearIdle)
    versionClearIdle = null
  }

  if (!isNil(versionClearTimer)) {
    window.clearTimeout(versionClearTimer)
    versionClearTimer = null
  }

  if (isFunction(window.requestIdleCallback)) {
    versionClearIdle = window.requestIdleCallback(clearVersionsIfClosed, {
      timeout: VERSION_CLEAR_IDLE_TIMEOUT_MS,
    })

    return
  }

  versionClearTimer = window.setTimeout(clearVersionsIfClosed, 0)
}

function handleOpenChange(isNextOpen: boolean): void {
  if (!isNextOpen) {
    useHistoryViewerStore.getState().close()
    scheduleVersionClear()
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
    isEnabled: isOpen,
    onPrevious: nav.onPrevious,
    onNext: nav.onNext,
    scopeRef,
  })

  useEffect(() => {
    preloadPosters([backdropPoster])
  }, [backdropPoster])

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
      backdropClassName="bg-scrim"
      showClose
      className={cn(
        'h-[calc(100vh-48px)] max-h-275 w-[calc(100vw-48px)] max-w-450 overflow-hidden glass p-3 linux:bg-page-2',
        isVideoViewer && '[--glass-filter:none]',
      )}
    >
      {!isNil(item) && (
        <div ref={scopeRef} className="flex h-full min-h-0 flex-col gap-3 compact:flex-row">
          <div className="flex min-h-[50vh] min-w-0 flex-1 compact:min-h-0">
            <HistoryModalMedia
              key={item.id}
              item={item}
              nav={nav}
              toolbar={recordToolbar({ item, render: props.toolbar, isSelecting })}
              backdrop={stageBackdrop(item, backdropPoster)}
              onCancel={handleCancel}
            />
          </div>
          <div
            className="group/card min-h-0 w-88 shrink-0 overflow-hidden"
            style={{ minWidth: DETAILS_MIN_WIDTH }}
          >
            <DetailsPanel item={item} topRightInset />
          </div>
        </div>
      )}
    </Modal>
  )
}
