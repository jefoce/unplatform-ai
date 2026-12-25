'use client'

import { useEffect, useRef } from 'react'
import { isNil, noop } from 'lodash-es'
import { X } from 'lucide-react'
import { mutate } from 'swr'

import { engineGradeOf, type PictureStats } from '@/core/grade/grade'
import type { GradeLookOption } from '@/core/grade/looks'
import { GRADE_LOOKS_KEY, removeGradeLook } from '@/lib/api/grades'
import { cn } from '@/lib/cn'
import { toastError } from '@/lib/notify'

import type { GradeWorker } from './grade-worker'

interface GradeLookTileProps {
  option: GradeLookOption
  isSelected: boolean
  isSaved: boolean
  worker: GradeWorker | null

  /**
   * Measured from the current frame, so a new value means the worker holds a new picture.
   */
  frameStats: PictureStats | null
  onSelect: (option: GradeLookOption) => void
}

/**
 * One look, painted on a small copy of the current picture.
 */
export function GradeLookTile(props: GradeLookTileProps) {
  const { option, isSelected, isSaved, worker, frameStats } = props
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    if (isNil(worker) || isNil(frameStats)) {
      return
    }

    let isStale = false

    void worker
      .render({ name: 'thumb', settings: engineGradeOf(option.grade), frame: 0 })
      .then((picture) => {
        const canvas = canvasRef.current

        if (isStale || isNil(canvas)) {
          return
        }

        canvas.width = picture.width
        canvas.height = picture.height
        canvas.getContext('2d')?.putImageData(picture, 0, 0)
      })
      // The stage reports a broken worker, a blank tile needs no second message.
      .catch(noop)

    return () => {
      isStale = true
    }
  }, [worker, frameStats, option])

  const handleSelect = (): void => {
    props.onSelect(option)
  }

  const handleRemove = (): void => {
    void removeGradeLook(option.id)
      .then(() => {
        return mutate(GRADE_LOOKS_KEY)
      })
      .catch(toastError)
  }

  return (
    <div className="group/look relative w-16 shrink-0">
      <button
        type="button"
        data-grade-look={option.id}
        aria-pressed={isSelected}
        onClick={handleSelect}
        className="flex w-full flex-col gap-1 text-center text-xxs text-fg-2"
      >
        <canvas
          ref={canvasRef}
          className={cn(
            'h-12 w-full rounded-chip border border-line object-cover',
            isSelected && 'border-accent',
          )}
        />
        <span className={cn('truncate', isSelected && 'text-fg')}>{option.name}</span>
      </button>
      {isSaved && (
        <button
          type="button"
          aria-label={`Delete look ${option.name}`}
          onClick={handleRemove}
          className="absolute top-1 right-1 flex size-4 items-center justify-center rounded-full bg-scrim text-fg opacity-0 group-hover/look:opacity-100 focus-visible:opacity-100"
        >
          <X size={10} aria-hidden />
        </button>
      )}
    </div>
  )
}
