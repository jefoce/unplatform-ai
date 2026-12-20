'use client'

import { type ReactNode, useRef } from 'react'

import { cn } from '@/lib/cn'
import { usePixelSnap } from '@/lib/use-pixel-snap'

import { RetryImage } from './RetryImage'
import { stageGradient } from './stage-gradients'
import { StageNavButton } from './StageNavButton'

interface StageImageBackdrop {
  kind: 'image'
  src: string
}

interface StageGradientBackdrop {
  kind: 'gradient'
  seed: string
}

export type StageBackdrop = StageImageBackdrop | StageGradientBackdrop

export interface StageNav {
  hasPrevious: boolean
  hasNext: boolean
  onPrevious: () => void
  onNext: () => void
}

interface MediaStageProps {
  backdrop: StageBackdrop
  children: ReactNode
  nav?: StageNav
  toolbar?: ReactNode
  stageOverlay?: ReactNode
  className?: string
}

/**
 * Media area with a blurred thumb or hashed gradient behind the content.
 * @public
 */
export function MediaStage(props: MediaStageProps) {
  const { backdrop, children, nav, toolbar, stageOverlay, className } = props
  const toolbarRef = useRef<HTMLDivElement>(null)

  usePixelSnap(toolbarRef, Boolean(toolbar))

  const backdropKey = backdrop.kind === 'image' ? backdrop.src : backdrop.seed

  return (
    <div
      data-media-stage
      className={cn(
        'group/stage relative isolate flex min-h-0 flex-1 items-center justify-center overflow-hidden',
        className ?? 'rounded-card',
      )}
    >
      <div data-stage-backdrop={backdropKey} className="pointer-events-none absolute inset-0 -z-10">
        {backdrop.kind === 'image' && (
          <RetryImage
            src={backdrop.src}
            alt=""
            aria-hidden
            draggable={false}
            loading="lazy"
            className="size-full scale-110 object-cover opacity-70"
          />
        )}
        {backdrop.kind === 'gradient' && (
          <div aria-hidden className={cn('size-full', stageGradient(backdrop.seed))} />
        )}
      </div>

      <div aria-hidden className="absolute inset-0 -z-10 bg-backdrop/90" />

      <div
        data-stage-clip
        style={{ containerType: 'size' }}
        className="relative flex size-full min-h-0 items-center justify-center rounded-card p-6"
      >
        {children}
      </div>

      {Boolean(stageOverlay) && (
        <div
          data-stage-overlay
          className="@container absolute inset-0 z-10 overflow-hidden bg-surface"
          style={{ borderRadius: 'inherit' }}
        >
          {stageOverlay}
        </div>
      )}

      {Boolean(toolbar) && (
        <div
          ref={toolbarRef}
          data-slot="toolbar"
          className="pointer-events-none absolute top-4 right-4 z-10 flex gap-2 rounded-full glass p-1 opacity-0 transition-opacity will-change-transform group-hover/stage:pointer-events-auto group-hover/stage:opacity-100 has-focus-visible:pointer-events-auto has-focus-visible:opacity-100 has-data-[tool-open=true]:pointer-events-auto has-data-[tool-open=true]:opacity-100 max-compact:right-16 pointer-coarse:pointer-events-auto pointer-coarse:opacity-100"
        >
          {toolbar}
        </div>
      )}

      {nav && (
        <>
          <StageNavButton
            side="left"
            disabled={!nav.hasPrevious}
            onClick={nav.onPrevious}
            revealOnHover
          />
          <StageNavButton side="right" disabled={!nav.hasNext} onClick={nav.onNext} revealOnHover />
        </>
      )}
    </div>
  )
}
