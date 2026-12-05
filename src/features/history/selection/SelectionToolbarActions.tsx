'use client'

import { Download, ImagePlus, Scissors, Sparkles } from 'lucide-react'

import { HISTORY_BATCH_MAX } from '@/core/constants'
import { cn } from '@/lib/cn'
import { CONTROL_HEIGHT_CLASSES } from '@/ui/control-size'
import { Tooltip } from '@/ui/Tooltip'

export const ACTION_BUTTON_CLASSES = `inline-flex ${CONTROL_HEIGHT_CLASSES.md} shrink-0 items-center justify-center rounded-control glass-control text-sm font-medium whitespace-nowrap text-fg transition-colors hover:bg-hover-strong disabled:pointer-events-none disabled:opacity-40`

function upscaleTitle(canUpscale: boolean, count: number): string {
  if (canUpscale) {
    return `Upscale ${count} selected images`
  }

  return `Select up to ${HISTORY_BATCH_MAX} images`
}

function removeBackgroundTitle(canRemoveBackground: boolean, count: number): string {
  if (canRemoveBackground) {
    return `Remove the background from ${count} selected images`
  }

  return `Select up to ${HISTORY_BATCH_MAX} images`
}

interface SelectionToolbarActionHandlers {
  onReference: () => void
  onUpscale: () => void
  onRemoveBackground: () => void
  onDownload: () => void
}

interface SelectionToolbarActionsProps {
  count: number
  noun: string
  completedCount: number
  isBusy: boolean
  canReference: boolean
  canUpscale: boolean
  isUpscaling: boolean
  canRemoveBackground: boolean
  isRemovingBackground: boolean
  actions: SelectionToolbarActionHandlers
}

/**
 * Image tools and download for the current selection.
 */
export function SelectionToolbarActions(props: SelectionToolbarActionsProps) {
  const { count, noun, completedCount, isBusy, canReference, canUpscale, canRemoveBackground } =
    props

  const canDownload = completedCount > 0

  const referenceTitle = canReference
    ? 'Use the selected item as a reference'
    : 'Select one item to use as a reference'

  const downloadTitle = canDownload
    ? `Download ${completedCount} selected ${noun}`
    : 'Nothing finished to download'

  return (
    <>
      <Tooltip content={referenceTitle}>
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

      <Tooltip content={upscaleTitle(canUpscale, count)}>
        <span className="inline-flex">
          <button
            type="button"
            className={cn(ACTION_BUTTON_CLASSES, 'gap-1.5 px-3.5')}
            disabled={!canUpscale}
            onClick={props.actions.onUpscale}
          >
            <Sparkles size={15} aria-hidden />
            Upscale
          </button>
        </span>
      </Tooltip>

      <Tooltip content={removeBackgroundTitle(canRemoveBackground, count)}>
        <span className="inline-flex">
          <button
            type="button"
            className={cn(ACTION_BUTTON_CLASSES, 'gap-1.5 px-3.5')}
            disabled={!canRemoveBackground}
            onClick={props.actions.onRemoveBackground}
          >
            <Scissors size={15} aria-hidden />
            Remove BG
          </button>
        </span>
      </Tooltip>

      <Tooltip content={downloadTitle}>
        <span className="inline-flex">
          <button
            type="button"
            className={cn(ACTION_BUTTON_CLASSES, 'gap-1.5 px-3.5')}
            disabled={!canDownload || isBusy}
            onClick={props.actions.onDownload}
          >
            <Download size={15} aria-hidden />
            Download {completedCount}
          </button>
        </span>
      </Tooltip>
    </>
  )
}
