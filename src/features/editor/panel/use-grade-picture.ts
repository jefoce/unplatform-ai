'use client'

import { useEffect, useState } from 'react'
import { isEmpty } from 'lodash-es'

import type { PictureStats } from '@/core/grade/grade'
import { GRADE_PREVIEW_PX } from '@/core/grade/preview'
import { drawFrame, loadPicture } from '@/features/tools/grade/grade-frame'
import { thumbUrl } from '@/lib/api/media-urls'
import { toastError } from '@/lib/notify'

import { timelineGradeWorker } from '../preview/grade-tables'

const PICTURE_WIDTH = 480

async function sendPicture(ref: string): Promise<PictureStats> {
  const worker = timelineGradeWorker()
  const image = await loadPicture(thumbUrl({ ref, w: PICTURE_WIDTH }))
  const size = { width: image.naturalWidth, height: image.naturalHeight }

  worker.setPicture('thumb', drawFrame({ source: image, size, shortSide: GRADE_PREVIEW_PX.thumb }))

  return worker.measure(drawFrame({ source: image, size, shortSide: GRADE_PREVIEW_PX.slow }))
}

/** Gives the Grade worker the picture of a clip, for the look tiles and for Match. */
export function useGradePicture(ref: string): PictureStats | null {
  const [stats, setStats] = useState<PictureStats | null>(null)

  useEffect(() => {
    if (isEmpty(ref)) {
      return
    }

    let isStale = false

    sendPicture(ref)
      .then((next) => {
        if (!isStale) {
          setStats(next)
        }
      })
      .catch(toastError)

    return () => {
      isStale = true
    }
  }, [ref])

  return stats
}
