'use client'

import { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { isNil } from 'lodash-es'

import { thumbUrl } from '@/lib/api/media-urls'
import { preloadPosters } from '@/lib/preload-posters'
import { useChainKeys } from '@/lib/use-chain-keys'
import { MediaStage } from '@/ui/MediaStage'
import { Modal } from '@/ui/Modal'

import {
  type ActionKey,
  closePreview,
  type PreviewItem,
  type PreviewRequest,
  usePreviewStore,
} from './preview-store'
import { PreviewBody } from './PreviewBody'
import { PreviewFooter } from './PreviewFooter'
import { PreviewHeader } from './PreviewHeader'

/** 64 px thumb the stage blurs behind an image or video, undefined otherwise. */
function previewBodyKey(item: PreviewItem | undefined): string {
  return item?.id ?? 'none'
}

function stagePoster(item: PreviewItem | undefined): string | undefined {
  if (isNil(item) || item.missing === true) {
    return undefined
  }

  if (item.kind !== 'image' && item.kind !== 'video') {
    return undefined
  }

  const ref = item.previewRef ?? `uploads/${item.id}`

  return thumbUrl({ ref, w: 64, isBlurred: true })
}

function stageBackdrop(item: PreviewItem | undefined, poster: string | undefined) {
  if (isNil(poster)) {
    return { kind: 'gradient' as const, seed: item?.id ?? 'missing' }
  }

  return { kind: 'image' as const, src: poster }
}

function handleOpenChange(isOpen: boolean): void {
  if (!isOpen) {
    closePreview()
  }
}

interface PreviewToolbarParams {
  request: PreviewRequest
  item: PreviewItem | undefined
  render: ((item: PreviewItem) => ReactNode) | undefined
}

/** Toolbar node for the current item, null when the opener opts out or it is missing. */
function previewToolbar(params: PreviewToolbarParams): ReactNode {
  const { request, item, render } = params

  if (isNil(render) || isNil(item) || item.missing === true || request.allowUse === false) {
    return null
  }

  return render(item)
}

interface RunPreviewActionParams {
  request: PreviewRequest | null
  item: PreviewItem | undefined
  key: ActionKey
  onRefresh: () => void
}

/**
 * Select and deselect refresh after the opener commits its selection.
 * They close only without a true return, every other action closes before it runs.
 */
function runPreviewAction(params: RunPreviewActionParams): void {
  const { request, item, key, onRefresh } = params
  const action = request?.actions?.[key]

  if (!action || !item) {
    return
  }

  if (key === 'select' || key === 'deselect') {
    const isKeepOpen = action(item) === true

    onRefresh()

    if (!isKeepOpen) {
      closePreview()
    }

    return
  }

  closePreview()
  action(item)
}

/** Escape closes the preview before any panel below it sees the key. */
function usePreviewEscape(isOpen: boolean): void {
  useLayoutEffect(() => {
    if (!isOpen) {
      return
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') {
        return
      }

      event.preventDefault()
      event.stopPropagation()
      closePreview()
    }

    window.addEventListener('keydown', handleKeyDown, true)

    return () => {
      window.removeEventListener('keydown', handleKeyDown, true)
    }
  }, [isOpen])
}

/** Refreshes after the opener effect commits its latest selection. */
function useSelectionRefresh(): () => void {
  const [count, setCount] = useState(0)

  useEffect(() => {
    if (count === 0) {
      return
    }

    usePreviewStore.getState().refresh()
  }, [count])

  const requestRefresh = () => {
    setCount((current) => {
      return current + 1
    })
  }

  return requestRefresh
}

interface NeighbourPreloadParams {
  item: PreviewItem | undefined
  index: number
  items: PreviewItem[]
  bodyKey: string
}

/**
 * Preloads the neighbour posters once the visible item has painted.
 * Images report a paint through the returned callback, other kinds paint at once.
 */
function useNeighbourPreload(params: NeighbourPreloadParams): () => void {
  const { item, index, items, bodyKey } = params
  const [paintedKey, setPaintedKey] = useState<string | null>(null)
  const hasImmediatePaint = !isNil(item) && item.kind !== 'image'
  const isPainted = hasImmediatePaint || paintedKey === bodyKey

  const handlePaint = useCallback(() => {
    setPaintedKey(bodyKey)
  }, [bodyKey])

  useEffect(() => {
    if (!isPainted) {
      return
    }

    preloadPosters([stagePoster(items[index - 1]), stagePoster(items[index + 1])])
  }, [index, isPainted, items])

  return handlePaint
}

interface MediaPreviewModalProps {
  toolbar?: (item: PreviewItem) => ReactNode
}

/** Full-size media preview with header, navigation and opener actions. */
export function MediaPreviewModal(props: MediaPreviewModalProps) {
  const { toolbar: renderToolbar } = props

  const request = usePreviewStore((state) => {
    return state.request
  })

  const version = usePreviewStore((state) => {
    return state.version
  })

  const [lastRequest, setLastRequest] = useState(request)
  const [index, setIndex] = useState(request?.index ?? 0)
  const scopeRef = useRef<HTMLDivElement>(null)

  if (request !== lastRequest) {
    setLastRequest(request)
    setIndex(request?.index ?? 0)
  }

  const items = request?.items ?? []
  const item = items.at(index)
  const playerId = item ? `preview:${item.id}` : ''
  const bodyKey = previewBodyKey(item)
  const handleBodyPaint = useNeighbourPreload({ item, index, items, bodyKey })
  const backdropPoster = stagePoster(item)

  const requestRefresh = useSelectionRefresh()

  const handleRun = (key: ActionKey) => {
    runPreviewAction({ request, item, key, onRefresh: requestRefresh })
  }

  const handlePrev = useCallback(() => {
    setIndex((current) => {
      return Math.max(0, current - 1)
    })
  }, [])

  const handleNext = useCallback(() => {
    setIndex((current) => {
      return Math.min(items.length - 1, current + 1)
    })
  }, [items.length])

  useChainKeys({ isEnabled: !isNil(request), onPrevious: handlePrev, onNext: handleNext, scopeRef })
  usePreviewEscape(!isNil(request))

  if (!request) {
    return null
  }

  const toolbar = previewToolbar({ request, item, render: renderToolbar })

  return (
    <Modal
      open
      onOpenChange={handleOpenChange}
      label="Media preview"
      backdropClassName="bg-black/80"
      showClose
      keepPanels
      className="flex h-[calc(100vh-48px)] max-h-275 w-[calc(100vw-48px)] max-w-450 flex-col overflow-hidden glass p-0 linux:bg-page-2"
    >
      <div ref={scopeRef} className="flex min-h-0 flex-1 flex-col gap-3 p-3">
        <PreviewHeader item={item} actions={request.actions} />

        <MediaStage
          className="rounded-control"
          backdrop={stageBackdrop(item, backdropPoster)}
          toolbar={toolbar}
          nav={{
            hasPrevious: index > 0,
            hasNext: index < items.length - 1,
            onPrevious: handlePrev,
            onNext: handleNext,
          }}
        >
          <PreviewBody
            key={bodyKey}
            item={item}
            playerId={playerId}
            seekKeys="shiftArrows"
            autoPlay
            onReady={handleBodyPaint}
          />
        </MediaStage>

        <PreviewFooter key={version} item={item} actions={request.actions} onRun={handleRun} />
      </div>
    </Modal>
  )
}
