'use client'

import { isNil } from 'lodash-es'
import { Image as ImageIcon, Maximize2, X } from 'lucide-react'
import type { MouseEvent } from 'react'

import type { UploadItem } from '@/core/schemas/upload-item'
import { LinkedVersionChip } from '@/features/media-picker/references/LinkedVersionChip'
import { thumbUrl } from '@/lib/api/media-urls'
import { cn } from '@/lib/cn'
import { RetryImage } from '@/ui/RetryImage'

import { FrameSlotMissing } from './FrameSlotMissing'

interface FrameSlotCardProps {
  label: string
  upload?: UploadItem
  hasFrame: boolean
  isBroken: boolean
  isPreviewable: boolean
  isDisabled: boolean
  disabledReason?: string
  onPress: () => void
  onRemove: (event: MouseEvent<HTMLButtonElement>) => void
  onVersionReplace?: (upload: UploadItem) => void
}

/**
 * Keeps the disabled hint on the trigger without a JSX ternary.
 */
function disabledTitle(isDisabled: boolean, reason?: string): string | undefined {
  if (!isDisabled) {
    return undefined
  }

  return reason
}

function visibleFrameUpload(upload: UploadItem | undefined, isBroken: boolean): UploadItem | null {
  if (isBroken || isNil(upload)) {
    return null
  }

  return upload
}

function removeButtonPosition(isBroken: boolean): string {
  if (isBroken) {
    return 'top-1 right-1 flex'
  }

  return '-top-1.5 -right-1.5 hidden group-hover:flex pointer-coarse:flex'
}

/**
 * Visual frame slot with preview, replace and remove controls.
 */
export function FrameSlotCard(props: FrameSlotCardProps) {
  const { label, upload, hasFrame, isBroken, isPreviewable, isDisabled } = props
  const previewLabel = isPreviewable ? `Preview ${label.toLowerCase()}` : label
  const frameUpload = visibleFrameUpload(upload, isBroken)

  return (
    <div
      data-keep-panels
      className={cn(
        'group relative h-34 w-full concentric border border-line glass-control p-2',
        isDisabled && 'opacity-50',
      )}
    >
      <div className="relative size-full overflow-hidden concentric [--inset:0.5rem] [--r-outer:calc(var(--radius-panel)-0.75rem)]">
        <button
          type="button"
          disabled={isDisabled}
          onClick={props.onPress}
          aria-label={previewLabel}
          title={disabledTitle(isDisabled, props.disabledReason)}
          className="absolute inset-0 z-0 size-full cursor-pointer disabled:cursor-not-allowed"
        />

        {!isNil(frameUpload) && (
          <RetryImage
            src={thumbUrl({ ref: `uploads/${frameUpload.id}`, w: 640 })}
            alt={label}
            placeholder={
              <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-fg-2">
                <ImageIcon size={16} aria-hidden />
              </span>
            }
            className="pointer-events-none absolute inset-0 size-full rounded-[inherit] bg-scrim/40 object-contain"
          />
        )}

        {isBroken && <FrameSlotMissing label={label} onPress={props.onPress} />}

        {isPreviewable && (
          <span className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center opacity-0 transition-opacity group-hover:opacity-100 pointer-coarse:opacity-100">
            <span className="flex size-7 items-center justify-center rounded-full bg-solid-overlay text-fg">
              <Maximize2 size={12} aria-hidden />
            </span>
          </span>
        )}

        {!isBroken && <LinkedVersionChip upload={upload} onReplace={props.onVersionReplace} />}

        {!hasFrame && (
          <>
            <div
              data-center-content
              className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2"
            >
              <span className="flex size-10 items-center justify-center rounded-full bg-surface-2 text-fg-2 mix-blend-luminosity shadow-empty-icon">
                <ImageIcon size={16} aria-hidden />
              </span>
              <span className="cursor-default text-sm font-medium text-fg-2">{label}</span>
            </div>
            <span className="pointer-events-none absolute top-0 right-0 concentric bg-surface-2 px-1.5 py-1 text-3xs font-normal text-fg-2">
              Optional
            </span>
          </>
        )}
      </div>

      {hasFrame && (
        <button
          type="button"
          onClick={props.onRemove}
          aria-label={`Remove ${label.toLowerCase()}`}
          className={cn(
            'absolute z-20 size-6 items-center justify-center rounded-full bg-solid-overlay text-fg hover:bg-stage',
            removeButtonPosition(isBroken),
          )}
        >
          <X size={12} aria-hidden />
        </button>
      )}
    </div>
  )
}
