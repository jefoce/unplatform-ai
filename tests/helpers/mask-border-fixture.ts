import type { RgbaPixels } from '@/server/tools/mask/pixels'

export type RgbaColor = readonly [number, number, number, number]

export interface SolidPixelsParams {
  width: number
  height: number
  color: RgbaColor
}

export interface MixExpectedChannelParams {
  source: number
  base: number
  weight: number
}

export function solidPixels(params: SolidPixelsParams): RgbaPixels {
  const { width, height, color } = params
  const data = Buffer.alloc(width * height * 4)

  for (let index = 0; index < width * height; index += 1) {
    const offset = index * 4

    data[offset] = color[0]
    data[offset + 1] = color[1]
    data[offset + 2] = color[2]
    data[offset + 3] = color[3]
  }

  return { data, width, height }
}

export function mixExpectedChannel(params: MixExpectedChannelParams): number {
  const { source, base, weight } = params

  return Math.round((source * (255 - weight) + base * weight) / 255)
}

export function channelAt(
  data: Buffer,
  x: number,
  y: number,
  width: number,
  channel: number,
): number {
  return data[(y * width + x) * 4 + channel] ?? 0
}
