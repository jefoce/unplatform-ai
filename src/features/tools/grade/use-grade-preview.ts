'use client'

import { type RefObject, useEffect, useState } from 'react'
import { isNil } from 'lodash-es'

import type { Grade, PictureStats } from '@/core/grade/grade'
import { toastError } from '@/lib/notify'

import type { FramePictures } from './grade-frame'
import { createGradeRenderer, type GradeRenderer } from './grade-renderer'
import { createGradeWorker, type GradeWorker } from './grade-worker'

interface UseGradePreviewParams {
  canvasRef: RefObject<HTMLCanvasElement | null>
  pictures: FramePictures | null
  grade: Grade
  frame: number
}

export interface GradePreviewState {
  worker: GradeWorker | null
  isPainted: boolean
  sourceStats: PictureStats | null
}

function paintCanvas(canvas: HTMLCanvasElement | null, picture: ImageData): void {
  if (isNil(canvas)) {
    return
  }

  if (canvas.width !== picture.width || canvas.height !== picture.height) {
    canvas.width = picture.width
    canvas.height = picture.height
  }

  canvas.getContext('2d')?.putImageData(picture, 0, 0)
}

/**
 * Live preview of the draft on the current frame.
 */
export function useGradePreview(params: UseGradePreviewParams): GradePreviewState {
  const { canvasRef, pictures, grade, frame } = params
  const [worker, setWorker] = useState<GradeWorker | null>(null)
  const [renderer, setRenderer] = useState<GradeRenderer | null>(null)
  const [isPainted, setIsPainted] = useState(false)
  const [sourceStats, setSourceStats] = useState<PictureStats | null>(null)

  useEffect(() => {
    let next: GradeRenderer | null = null

    const nextWorker = createGradeWorker({
      onReady: () => {
        next = createGradeRenderer({
          worker: nextWorker,
          onPaint: (picture) => {
            paintCanvas(canvasRef.current, picture)
            setIsPainted(true)
          },
          onError: toastError,
        })

        setWorker(nextWorker)
        setRenderer(next)
      },
      onFail: toastError,
    })

    return () => {
      next?.dispose()
      nextWorker.terminate()
    }
  }, [canvasRef])

  useEffect(() => {
    renderer?.setGrade(grade)
  }, [renderer, grade])

  useEffect(() => {
    if (isNil(renderer) || isNil(worker) || isNil(pictures)) {
      return
    }

    renderer.setFrame(pictures, frame)
    void worker.measure(pictures.slow).then(setSourceStats).catch(toastError)
  }, [renderer, worker, pictures, frame])

  return { worker, isPainted, sourceStats }
}
