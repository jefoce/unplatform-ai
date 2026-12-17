'use client'

import { type DragEvent, type RefObject, useEffect } from 'react'
import { isEmpty, isNil } from 'lodash-es'

import type { UploadItem } from '@/core/schemas/upload-item'
import { linkDroppedPaths } from '@/features/shared/link-dropped'
import { uploadDroppedFiles } from '@/features/shared/upload-dropped'
import { toastError } from '@/lib/notify'
import { getPlatform } from '@/lib/platform'
import { useLatest } from '@/lib/use-latest'
import type { DragPoint } from '@/ui/pointer-drag-controller'

interface StagePoint {
  x: number
  y: number
}

interface UseStageFileDropParams {
  areaRef: RefObject<HTMLDivElement | null>
  isFileDropEnabled: boolean
  resolvePoint: (point: DragPoint) => StagePoint | null
  placeItems: (items: UploadItem[], point: StagePoint) => void
}

export interface StageFileDropState {
  handleFileDrop: (event: DragEvent<HTMLDivElement>) => void
}

interface RunDropParams {
  point: StagePoint
  load: () => Promise<UploadItem[]>
}

function isPointInsideElement(element: HTMLElement | null, point: DragPoint): boolean {
  if (isNil(element)) {
    return false
  }

  const rect = element.getBoundingClientRect()

  return (
    rect.width > 0 &&
    rect.height > 0 &&
    point.x >= rect.left &&
    point.x <= rect.right &&
    point.y >= rect.top &&
    point.y <= rect.bottom
  )
}

export function useStageFileDrop(params: UseStageFileDropParams): StageFileDropState {
  const { areaRef, isFileDropEnabled, resolvePoint, placeItems } = params

  const runDrop = (input: RunDropParams): void => {
    const { point, load } = input

    const run = async () => {
      try {
        placeItems(await load(), point)
      } catch (error) {
        toastError(error, 'Could not add this reference')
      }
    }

    void run()
  }

  const dropPaths = (paths: string[], rawPoint: StagePoint): void => {
    const point = resolvePoint(rawPoint)

    if (isNil(point)) {
      return
    }

    runDrop({
      point,
      load: () => {
        return linkDroppedPaths({ paths, kinds: ['image'] })
      },
    })
  }

  const pathsDropRef = useLatest((paths: string[], rawPoint: StagePoint): void => {
    if (!isFileDropEnabled || !isPointInsideElement(areaRef.current, rawPoint)) {
      return
    }

    dropPaths(paths, rawPoint)
  })

  useEffect(() => {
    if (!isFileDropEnabled) {
      return
    }

    let isCancelled = false
    let stop: (() => void) | null = null

    void (async () => {
      const platform = await getPlatform()

      if (isCancelled) {
        return
      }

      const unsubscribe = await platform.onFileDrop((event) => {
        if (event.type !== 'drop') {
          return
        }

        pathsDropRef.current(event.paths, { x: event.x, y: event.y })
      })

      if (isCancelled) {
        unsubscribe()

        return
      }

      stop = unsubscribe
    })()

    return () => {
      isCancelled = true
      stop?.()
    }
  }, [isFileDropEnabled, pathsDropRef])

  const handleFileDrop = (event: DragEvent<HTMLDivElement>): void => {
    const files = Array.from(event.dataTransfer?.files ?? [])

    if (!isFileDropEnabled || isEmpty(files)) {
      return
    }

    event.preventDefault()

    const point = resolvePoint({ x: event.clientX, y: event.clientY })

    if (isNil(point)) {
      return
    }

    runDrop({
      point,
      load: () => {
        return uploadDroppedFiles({ files, kinds: ['image'] })
      },
    })
  }

  return { handleFileDrop }
}
