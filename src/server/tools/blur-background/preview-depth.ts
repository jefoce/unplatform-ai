import 'server-only'

import { clamp, isNil } from 'lodash-es'

import { createTtlCache } from '../../sync/ttl-cache'
import { encodeResult } from '../clean-up/compose'
import { depthPreviewPixels, focusPlaneOf } from './depth-plane'
import type { DepthMap } from './engine'

interface CachedPreviewDepth {
  depth: string
  autoFocus: number
}

interface PreviewDepthParams {
  recordId: string
  versionId: string
  maxSide: number
  focus: number | null | undefined
  depth: DepthMap
  subject: DepthMap | null
  width: number
  height: number
}

export interface PreviewDepth {
  depth: string
  focusDepth: number
}

// The depth dot field only changes with the source and the render size.
const previewDepthCache = createTtlCache<CachedPreviewDepth>({
  key: 'blurPreviewDepth',
  okTtlMs: 10 * 60_000,
  failTtlMs: 30_000,
})

/**
 * Content depth map at the preview size plus the plane the dots compare to.
 */
export async function previewDepthOf(params: PreviewDepthParams): Promise<PreviewDepth> {
  const { recordId, versionId, maxSide, focus, depth, subject, width, height } = params

  const cached = await previewDepthCache.get(
    `${recordId}:${versionId}:${String(maxSide)}`,
    async () => {
      const pixels = depthPreviewPixels({ depth, width, height })
      const encoded = await encodeResult({ pixels, width, height, format: 'png' })
      const autoFocus = focusPlaneOf({ depth, width, height, subject: subject ?? undefined })

      return {
        value: {
          depth: `data:image/png;base64,${encoded.data.toString('base64')}`,
          autoFocus,
        },
        isOk: true,
      }
    },
  )

  let focusDepth = cached.autoFocus

  if (!isNil(focus)) {
    focusDepth = 1 - clamp(focus, 0, 100) / 100
  }

  return { depth: cached.depth, focusDepth }
}
