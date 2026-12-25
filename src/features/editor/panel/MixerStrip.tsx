'use client'

import { useRef } from 'react'
import { isNil } from 'lodash-es'

import { MAX_GAIN } from '@/core/editor/types'
import { cn } from '@/lib/cn'

import { useEditorStore } from '../editor-store'
import { type GestureMove, useGesture } from '../use-gesture'
import { gainPercent } from './format-value'
import { useMeter } from './use-meter'

interface MixerStripProps {
  label: string

  /** Null is the master. */
  trackId: string | null
  volume: number
  isDimmed: boolean
  onChange: (volume: number) => void
}

const KEY_STEP = 0.05

function clampGain(value: number): number {
  return Math.min(Math.max(0, value), MAX_GAIN)
}

/** Vertical fader with a live meter. */
export function MixerStrip(props: MixerStripProps) {
  const { label, trackId, volume, isDimmed } = props
  const railRef = useRef<HTMLDivElement>(null)
  const meterRef = useMeter(trackId)
  const { commit, cancelDrag } = useEditorStore.getState()

  const gainAt = (clientY: number): number => {
    const rail = railRef.current?.getBoundingClientRect()

    if (isNil(rail)) {
      return volume
    }

    return clampGain((1 - (clientY - rail.top) / rail.height) * MAX_GAIN)
  }

  const handleMove = (move: GestureMove) => {
    props.onChange(gainAt(move.event.clientY))
  }

  const handlePointerDown = useGesture({
    onMove: handleMove,
    onEnd: commit,
    onCancel: cancelDrag,
  })

  const handleReset = () => {
    props.onChange(1)
    commit()
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    const step = { ArrowUp: KEY_STEP, ArrowDown: -KEY_STEP }[event.key]

    if (!isNil(step)) {
      event.preventDefault()
      props.onChange(clampGain(volume + step))
      commit()
    }
  }

  return (
    <div
      className={cn('flex min-w-0 flex-1 flex-col items-center gap-2', isDimmed && 'opacity-50')}
    >
      <span className="text-xxs text-fg-2 tabular-nums">{gainPercent(volume)}</span>
      <div
        ref={railRef}
        role="slider"
        tabIndex={0}
        aria-label={`${label} volume`}
        aria-orientation="vertical"
        aria-valuemin={0}
        aria-valuemax={MAX_GAIN * 100}
        aria-valuenow={Math.round(volume * 100)}
        onPointerDown={handlePointerDown}
        onDoubleClick={handleReset}
        onKeyDown={handleKeyDown}
        className="group/fader relative w-8 flex-1 cursor-ns-resize touch-none outline-none"
      >
        <div className="absolute inset-y-0 left-1/2 w-2 -translate-x-1/2 overflow-hidden rounded-full bg-hover-strong">
          <div
            ref={meterRef}
            style={{ clipPath: 'inset(100% 0 0 0)' }}
            className="size-full bg-linear-to-t from-accent from-80% to-danger"
          />
        </div>
        <div className="absolute inset-x-0 top-1/2 h-px bg-line-strong" />
        <div
          className="absolute inset-x-0 h-3.5 translate-y-1/2 rounded-chip border border-line-strong bg-fg shadow-tile group-focus-visible/fader:bg-accent"
          style={{ bottom: `${(volume / MAX_GAIN) * 100}%` }}
        >
          <div className="absolute inset-x-1 top-1/2 h-px bg-page" />
        </div>
      </div>
      <span className="text-xs font-semibold text-fg-2">{label}</span>
    </div>
  )
}
