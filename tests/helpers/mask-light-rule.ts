import { alphaSupportBox, maskBorderDistances } from '@/server/tools/mask/border-distance'

export const LIGHT_REACH_SHORT_RATIO = 0.18
export const LIGHT_REACH_MASK_RATIO = 0.55

interface LightReachParams {
  area: Uint8Array
  width: number
  height: number
}

interface LightReachSizeParams {
  maskWidth: number
  maskHeight: number
  width: number
  height: number
}

interface OutsideRuleParams extends LightReachParams {
  composite: Buffer
  source: Buffer
  finalAlpha?: Uint8Array
  marginPx: number
}

interface PixelDiffersParams {
  composite: Buffer
  source: Buffer
  offset: number
}

export interface OutsideRuleResult {
  beyondReachDiff: number
  changedOutsideRegion: number
}

export function lightReachSize(params: LightReachSizeParams): number {
  const { maskWidth, maskHeight, width, height } = params
  const shortSide = Math.min(width, height)
  const maskShortSide = Math.min(maskWidth, maskHeight)

  return Math.min(shortSide * LIGHT_REACH_SHORT_RATIO, maskShortSide * LIGHT_REACH_MASK_RATIO)
}

export function lightReach(params: LightReachParams): number {
  const { area, width, height } = params
  const box = alphaSupportBox({ alpha: area, width, height })

  if (box === null) {
    return 0
  }

  return lightReachSize({
    maskWidth: box.width,
    maskHeight: box.height,
    width,
    height,
  })
}

export function outsideDistances(params: LightReachParams): Float64Array {
  const { area, width, height } = params

  const outside = area.map((value) => {
    return value > 0 ? 0 : 1
  })

  return maskBorderDistances({
    alpha: outside,
    width,
    height,
    box: { left: 0, top: 0, width, height },
  })
}

function pixelDiffers(params: PixelDiffersParams): boolean {
  const { composite, source, offset } = params

  for (const channel of [0, 1, 2]) {
    if (composite[offset + channel] !== source[offset + channel]) {
      return true
    }
  }

  return false
}

export function checkLightOutsideRule(params: OutsideRuleParams): OutsideRuleResult {
  const { composite, source, area, width, height, marginPx } = params
  const finalAlpha = params.finalAlpha ?? new Uint8Array(width * height)
  const reach = lightReach({ area, width, height })
  const distances = outsideDistances({ area, width, height })
  let beyondReachDiff = 0
  let changedOutsideRegion = 0

  for (const [index, value] of finalAlpha.entries()) {
    if (value !== 0) {
      continue
    }

    const x = index % width
    const y = (index - x) / width
    const offset = (y * width + x) * 4

    if (!pixelDiffers({ composite, source, offset })) {
      continue
    }

    changedOutsideRegion += 1

    if ((distances[index] ?? 0) > marginPx + reach) {
      beyondReachDiff += 1
    }
  }

  return { beyondReachDiff, changedOutsideRegion }
}
