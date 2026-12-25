'use client'

import { isNil } from 'lodash-es'

import { engineGradeOf, type Grade } from '@/core/grade/grade'
import {
  GRADE_PREVIEW_BUDGET_MS,
  GRADE_PREVIEW_PX,
  GRADE_SHARP_DELAY_MS,
} from '@/core/grade/preview'

import type { FramePictures } from './grade-frame'
import type { GradeWorker } from './grade-worker'

type PreviewSize = 'drag' | 'slow' | 'sharp'

type TimerId = ReturnType<typeof setTimeout>

interface GradeRendererParams {
  worker: GradeWorker
  onPaint: (picture: ImageData) => void
  onError: (error: unknown) => void
}

export interface GradeRenderer {
  setFrame: (pictures: FramePictures, frame: number) => void
  setGrade: (grade: Grade) => void
  dispose: () => void
}

const RECENT_COUNT = 5

interface PreviewPace {
  remember: (size: PreviewSize, elapsedMs: number) => void
  dragSize: () => PreviewSize
  forget: () => void
}

/**
 * Watches how long drag previews take and picks the small picture on a slow computer.
 */
function createPace(): PreviewPace {
  let recent: number[] = []

  return {
    remember: (size, elapsedMs) => {
      if (size === 'drag') {
        recent = [...recent, elapsedMs].slice(-RECENT_COUNT)
      }
    },
    forget: () => {
      recent = []
    },
    dragSize: () => {
      const slowCount = recent.filter((elapsed) => {
        return elapsed > GRADE_PREVIEW_BUDGET_MS
      }).length

      const isSlow = slowCount > RECENT_COUNT / 2

      if (isSlow) {
        return 'slow'
      }

      return 'drag'
    },
  }
}

/**
 * Paints the newest settings and skips the ones in between. While a slider moves it uses a
 * small picture, and a smaller one on a slow computer. At rest it paints once more, sharp.
 */
export function createGradeRenderer(params: GradeRendererParams): GradeRenderer {
  const { worker, onPaint, onError } = params
  let grade: Grade | null = null
  let frame = 0
  let hasFrame = false
  let isBusy = false
  let isStale = false
  let isDisposed = false
  let sharpTimer: TimerId | null = null
  const pace = createPace()

  const clearSharp = (): void => {
    if (!isNil(sharpTimer)) {
      clearTimeout(sharpTimer)
      sharpTimer = null
    }
  }

  const paint = async (size: PreviewSize): Promise<void> => {
    if (isNil(grade) || !hasFrame || isDisposed) {
      return
    }

    isBusy = true
    isStale = false
    const startedAt = performance.now()

    try {
      const picture = await worker.render({ name: size, settings: engineGradeOf(grade), frame })

      pace.remember(size, performance.now() - startedAt)

      if (!isDisposed) {
        onPaint(picture)
      }
    } catch (error) {
      if (!isDisposed) {
        onError(error)
      }
    } finally {
      isBusy = false
    }

    if (isStale) {
      void paint(pace.dragSize())

      return
    }

    if (size === 'sharp') {
      // The computer may have been busy, so the next drag tries the full size again.
      pace.forget()
    } else {
      sharpTimer = setTimeout(() => {
        void paint('sharp')
      }, GRADE_SHARP_DELAY_MS)
    }
  }

  const refresh = (): void => {
    clearSharp()

    if (isBusy) {
      isStale = true

      return
    }

    void paint(pace.dragSize())
  }

  return {
    setFrame: (pictures, index) => {
      for (const size of Object.keys(GRADE_PREVIEW_PX) as (keyof FramePictures)[]) {
        worker.setPicture(size, pictures[size])
      }

      frame = index
      hasFrame = true
      refresh()
    },
    setGrade: (next) => {
      grade = next
      refresh()
    },
    dispose: () => {
      isDisposed = true
      clearSharp()
    },
  }
}
