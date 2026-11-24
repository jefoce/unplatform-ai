import 'server-only'

import { isNil } from 'lodash-es'

import sharp, { SHARP_INPUT_OPTIONS, sharpQueue } from '../../media/sharp'
import { areaFeatherPx, blendInto, readMaskAlpha, readRgba } from './pixels'

interface PrefillArea {
  png: Buffer
  refFile: string | null
}

export interface PrefillSourceParams {
  sourceFile: string
  areas: readonly PrefillArea[]
}

/**
 * Source with every area's ref covered into its shape, in area order.
 */
export async function prefillSource(params: PrefillSourceParams): Promise<Buffer> {
  const { sourceFile, areas } = params

  const source = await readRgba(sourceFile)
  const { width, height } = source
  const out = Buffer.from(source.data)
  const featherPx = areaFeatherPx(width, height)

  for (const area of areas) {
    const refFile = area.refFile

    if (isNil(refFile)) {
      continue
    }

    const layer = await sharpQueue.run(() => {
      return sharp(refFile, SHARP_INPUT_OPTIONS)
        .rotate()
        .resize({ width, height, fit: 'cover' })
        .ensureAlpha()
        .raw()
        .toBuffer()
    })

    const alpha = await readMaskAlpha({ png: area.png, width, height, featherPx })

    blendInto({ out, layer, alpha })
  }

  return sharpQueue.run(() => {
    return sharp(out, { raw: { width, height, channels: 4 } })
      .png()
      .toBuffer()
  })
}
