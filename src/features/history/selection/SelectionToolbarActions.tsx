'use client'

import { useState } from 'react'
import { isNil } from 'lodash-es'
import { Download, ImagePlus } from 'lucide-react'

import { plural } from '@/core/text'
import { cn } from '@/lib/cn'
import type { ImageGridItem } from '@/lib/feed/output-items'
import { Tooltip } from '@/ui/Tooltip'

import { ACTION_BUTTON_CLASSES } from './selection-action-classes'
import { SelectionUpscaleAction } from './SelectionUpscaleAction'

interface UpscaleTitleParams {
  canUpscale: boolean
  upscaleCount: number
  reason: string | null
}

export function upscaleTitle(params: UpscaleTitleParams): string {
  const { canUpscale, upscaleCount, reason } = params

  if (canUpscale) {
    return `Upscale ${plural(upscaleCount, 'selected image')}`
  }

  return reason ?? 'Select images to upscale'
}

interface ReferenceTitleParams {
  canReference: boolean
  reason: string | null
  count: number
}

function referenceTitle(params: ReferenceTitleParams): string {
  const { canReference, reason, count } = params

  if (!isNil(reason)) {
    return reason
  }

  if (canReference) {
    if (count === 1) {
      return 'Use the selected item as a reference'
    }

    return `Use ${count} selected items as references`
  }

  return 'Select items to use as references'
}

interface DownloadTitleParams {
  canDownload: boolean
  completedCount: number
  noun: string
}

function downloadTitle(params: DownloadTitleParams): string {
  const { canDownload, completedCount, noun } = params

  if (canDownload) {
    return `Download ${completedCount} selected ${noun}`
  }

  return 'Nothing finished to download'
}

interface SelectionToolbarActionHandlers {
  onReference: () => void
  onDownload: () => void
  onClear: () => void
}

interface SelectionToolbarActionsProps {
  count: number
  noun: string
  completedCount: number
  isBusy: boolean
  canReference: boolean
  referenceReason: string | null
  canUpscale: boolean
  upscaleReason: string | null
  upscaleItems: ImageGridItem[]
  actions: SelectionToolbarActionHandlers
}

/**
 * Reference, upscale and download for the current selection.
 */
export function SelectionToolbarActions(props: SelectionToolbarActionsProps) {
  const { count, noun, completedCount, isBusy, canReference, canUpscale } = props
  const { upscaleItems, upscaleReason } = props
  const [isUpscaleOpen, setIsUpscaleOpen] = useState(false)

  const canDownload = completedCount > 0
  const primaryUpscaleItem = upscaleItems[0] ?? null

  const handleCloseUpscale = () => {
    setIsUpscaleOpen(false)
  }

  const handleUpscaleStarted = () => {
    handleCloseUpscale()
    props.actions.onClear()
  }

  return (
    <>
      <Tooltip content={referenceTitle({ canReference, reason: props.referenceReason, count })}>
        <span className="inline-flex">
          <button
            type="button"
            aria-label="Reference"
            className={cn(ACTION_BUTTON_CLASSES, 'gap-1.5 px-3.5')}
            disabled={!canReference || isBusy}
            onClick={props.actions.onReference}
          >
            <ImagePlus size={15} aria-hidden />
            Reference
          </button>
        </span>
      </Tooltip>

      <SelectionUpscaleAction
        title={upscaleTitle({
          canUpscale,
          upscaleCount: upscaleItems.length,
          reason: upscaleReason,
        })}
        canUpscale={canUpscale}
        isOpen={isUpscaleOpen}
        items={upscaleItems}
        primaryItem={primaryUpscaleItem}
        onOpenChange={setIsUpscaleOpen}
        onStarted={handleUpscaleStarted}
        onClose={handleCloseUpscale}
      />

      <Tooltip content={downloadTitle({ canDownload, completedCount, noun })}>
        <span className="inline-flex">
          <button
            type="button"
            className={cn(ACTION_BUTTON_CLASSES, 'gap-1.5 px-3.5')}
            disabled={!canDownload || isBusy}
            onClick={props.actions.onDownload}
          >
            <Download size={15} aria-hidden />
            Download
          </button>
        </span>
      </Tooltip>
    </>
  )
}
