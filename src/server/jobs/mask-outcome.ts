import 'server-only'

import path from 'node:path'

import { isNil } from 'lodash-es'

import type { MaskCompositeReport } from '@/core/mask/composite-report'
import type { ImageRecord, MaskDebug } from '@/core/schemas/image-record'

import sharp, { sharpQueue } from '../media/sharp'
import { IMAGES_DIR, STORAGE_ROOT, toPosixRef } from '../paths'
import type { FinalMaskDebug } from '../tools/mask/post-process'
import { updateImage } from './image-record'

export interface SaveMaskOutcomeParams {
  record: ImageRecord
  debug: FinalMaskDebug | null
  report: MaskCompositeReport | null
  width: number
  height: number
}

/**
 * Writes the final region and alpha as small PNGs next to the generation
 * record and stores the composite numbers and edge decision on it.
 */
export async function saveMaskOutcome(params: SaveMaskOutcomeParams): Promise<void> {
  const { record, debug, report, width, height } = params

  if (isNil(debug) && isNil(report)) {
    return
  }

  let maskDebug: MaskDebug | undefined

  if (!isNil(debug)) {
    const regionFile = path.join(IMAGES_DIR, `${record.id}-mask-region.png`)
    const alphaFile = path.join(IMAGES_DIR, `${record.id}-mask-alpha.png`)
    const size = { width: 256, height: 256, fit: 'inside' as const }

    await sharpQueue.run(() => {
      return sharp(Buffer.from(debug.region), { raw: { width, height, channels: 1 } })
        .resize(size)
        .png()
        .toFile(regionFile)
    })

    await sharpQueue.run(() => {
      return sharp(Buffer.from(debug.alpha), { raw: { width, height, channels: 1 } })
        .resize(size)
        .png()
        .toFile(alphaFile)
    })

    maskDebug = {
      marginPx: debug.marginPx,
      grownPx: debug.grownPx,
      fallbacks: debug.fallbacks,
      featherPx: debug.featherPx,
      regionFile: toPosixRef(path.relative(STORAGE_ROOT, regionFile)),
      alphaFile: toPosixRef(path.relative(STORAGE_ROOT, alphaFile)),
    }
  }

  await updateImage(record.id, (current) => {
    return {
      ...current,
      maskDebug: maskDebug ?? current.maskDebug,
      maskComposite: report ?? current.maskComposite,
    }
  })
}
