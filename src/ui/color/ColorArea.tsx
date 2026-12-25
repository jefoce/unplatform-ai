'use client'

import { clamp, isNil } from 'lodash-es'
import type { KeyboardEvent, PointerEvent } from 'react'

import { hexOfHsv, type Hsv } from '@/core/media/hsv'

interface ColorAreaProps {
  color: Hsv
  onChange: (color: Hsv) => void
}

const KEY_STEP = 0.02

const KEY_WAYS: Record<string, readonly [number, number]> = {
  ArrowLeft: [-KEY_STEP, 0],
  ArrowRight: [KEY_STEP, 0],
  ArrowUp: [0, KEY_STEP],
  ArrowDown: [0, -KEY_STEP],
}

/** Saturation from left to right, brightness from bottom to top. */
export function ColorArea(props: ColorAreaProps) {
  const { color } = props
  const { hue, saturation, value } = color

  const change = (nextSaturation: number, nextValue: number) => {
    props.onChange({
      hue,
      saturation: clamp(nextSaturation, 0, 1),
      value: clamp(nextValue, 0, 1),
    })
  }

  const pick = (event: PointerEvent<HTMLElement>) => {
    const { left, top, width, height } = event.currentTarget.getBoundingClientRect()

    change((event.clientX - left) / width, 1 - (event.clientY - top) / height)
  }

  const handlePointerDown = (event: PointerEvent<HTMLElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId)
    pick(event)
  }

  const handlePointerMove = (event: PointerEvent<HTMLElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      pick(event)
    }
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const way = KEY_WAYS[event.key]

    if (!isNil(way)) {
      event.preventDefault()
      change(saturation + way[0], value + way[1])
    }
  }

  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label="Saturation and brightness"
      aria-valuenow={Math.round(saturation * 100)}
      aria-valuetext={`Saturation ${Math.round(saturation * 100)}%, brightness ${Math.round(value * 100)}%`}
      data-color-area
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onKeyDown={handleKeyDown}
      className="group/area relative h-36 w-full cursor-crosshair touch-none rounded-control outline-none"
      style={{
        backgroundColor: hexOfHsv({ hue, saturation: 1, value: 1 }),
        backgroundImage:
          'linear-gradient(to top, black, transparent), linear-gradient(to right, white, transparent)',
      }}
    >
      <span
        aria-hidden
        className="pointer-events-none absolute size-4 -translate-1/2 rounded-full border-2 border-fg shadow-float group-focus-visible/area:border-accent"
        style={{
          left: `${saturation * 100}%`,
          top: `${(1 - value) * 100}%`,
          backgroundColor: hexOfHsv(color),
        }}
      />
    </div>
  )
}
