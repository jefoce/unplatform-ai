'use client'

import { type RefObject, useEffect, useState } from 'react'
import { isNil } from 'lodash-es'

import { fittedBox, type StageBox } from './mask-stage-box'

interface UseMaskStageBoxParams {
  areaRef: RefObject<HTMLDivElement | null>
  imageWidth: number
  imageHeight: number
}

/**
 * Size and place the image box inside the clip area, letterboxed by its aspect.
 */
export function useMaskStageBox(params: UseMaskStageBoxParams): StageBox | null {
  const { areaRef, imageWidth, imageHeight } = params
  const [box, setBox] = useState<StageBox | null>(null)

  useEffect(() => {
    const area = areaRef.current

    if (isNil(area)) {
      return
    }

    const measure = (width: number, height: number) => {
      setBox(fittedBox({ areaWidth: width, areaHeight: height, imageWidth, imageHeight }))
    }

    measure(area.clientWidth, area.clientHeight)

    const observer = new ResizeObserver((entries) => {
      const [entry] = entries

      if (!isNil(entry)) {
        measure(entry.contentRect.width, entry.contentRect.height)
      }
    })

    observer.observe(area)

    return () => {
      observer.disconnect()
    }
  }, [areaRef, imageWidth, imageHeight])

  return box
}
