import 'server-only'

import { clamp, isNil } from 'lodash-es'

import { type DepthMap, focusDepth, focusValue, resampleDepth } from './engine'
import { subjectFocusDepth } from './portrait'

/**
 * Focus plane in 0..1 depth, using the median when the panel focus is auto.
 */
export interface FocusPlaneParams {
  depth: DepthMap
  width: number
  height: number
  focus?: number
  subject?: DepthMap
}

export function focusPlaneOf(params: FocusPlaneParams): number {
  const { depth, width, height, focus, subject } = params
  const fullDepth = resampleDepth({ depth, width, height })
  let auto = focusDepth(fullDepth)

  if (!isNil(subject)) {
    const fullSubject = resampleDepth({ depth: subject, width, height })

    auto = subjectFocusDepth(fullDepth, fullSubject)
  }

  return focusValue(focus, auto)
}

/**
 * Grayscale depth plane at the preview size, one byte per pixel.
 */
export interface DepthPreviewParams {
  depth: DepthMap
  width: number
  height: number
}

export function depthPreviewPixels(params: DepthPreviewParams): Buffer {
  const { depth, width, height } = params
  const fullDepth = resampleDepth({ depth, width, height })
  const out = Buffer.alloc(width * height * 4)

  for (let index = 0; index < width * height; index += 1) {
    const value = Math.round(clamp(fullDepth[index] ?? 0, 0, 1) * 255)

    out[index * 4] = value
    out[index * 4 + 1] = value
    out[index * 4 + 2] = value
    out[index * 4 + 3] = 255
  }

  return out
}
