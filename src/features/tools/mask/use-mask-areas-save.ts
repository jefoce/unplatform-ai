import { isNil } from 'lodash-es'

import { saveMaskSet } from '@/lib/api/tools'

import { encodeMask } from './mask-encode'
import type { MaskEditorTarget } from './use-mask-target'

interface SaveMaskAreasParams {
  target: MaskEditorTarget | null
  masks: Uint8Array[]
  width: number
  height: number
}

/**
 * Persists every area mask as a mask set slot.
 */
export async function saveMaskAreas(params: SaveMaskAreasParams): Promise<void> {
  const { target, masks, width, height } = params

  if (isNil(target?.recordId) || width <= 0 || height <= 0) {
    return
  }

  const encoded = await Promise.all(
    masks.map((mask) => {
      return encodeMask({ mask, width, height })
    }),
  )

  await saveMaskSet({ recordId: target.recordId, versionId: target.versionId, masks: encoded })
}
