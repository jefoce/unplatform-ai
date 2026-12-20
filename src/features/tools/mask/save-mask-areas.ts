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
 * An aborted signal stops the save before the server appends a root version.
 */
export async function saveMaskAreas(
  params: SaveMaskAreasParams,
  signal?: AbortSignal,
): Promise<void> {
  const { target, masks, width, height } = params

  if (isNil(target?.recordId) || width <= 0 || height <= 0) {
    return
  }

  const encoded = await Promise.all(
    masks.map((mask) => {
      return encodeMask({ mask, width, height })
    }),
  )

  if (signal?.aborted === true) {
    return
  }

  await saveMaskSet(
    { recordId: target.recordId, versionId: target.versionId, masks: encoded },
    signal,
  )
}
