import { clamp } from 'lodash-es'
import { z } from 'zod'

import { type CameraFraming, CameraFramingSchema } from './camera-moves'
import { curveAt } from './key-track'

export const MAX_CAMERA_KEYS = 50

/** The camera the user set by hand for one moment of the clip. */
const CameraKeySchema = z.object({
  at: z.number().min(0).max(1),
  framing: CameraFramingSchema,
})

export type CameraKey = z.infer<typeof CameraKeySchema>

/** One key would be a camera that stands still, which is the plain framing. */
export const CameraKeysSchema = z.array(CameraKeySchema).min(2).max(MAX_CAMERA_KEYS)

/** The same direction between -180 and 180. */
export function wrapDeg(deg: number): number {
  return deg - Math.round(deg / 360) * 360
}

/** Distance as a logarithm, so coming closer looks equally fast near and far. */
function numbersOf(framing: CameraFraming, azimuthDeg: number): number[] {
  const { target, distance, elevationDeg, fovDeg } = framing

  return [...target, Math.log(distance), azimuthDeg, elevationDeg, fovDeg]
}

/** Smooth path through the keys. The camera goes around the subject the short way. */
export function framingOfKeys(keys: readonly CameraKey[], at: number): CameraFraming {
  let azimuth = keys[0]?.framing.azimuthDeg ?? 0

  const numbers = keys.map((key): [number, number[]] => {
    azimuth += wrapDeg(key.framing.azimuthDeg - azimuth)

    return [key.at, numbersOf(key.framing, azimuth)]
  })

  const [x = 0, y = 0, z = 0, distance = 0, azimuthDeg = 0, elevationDeg = 0, fovDeg = 30] =
    curveAt({ keys: numbers, at })

  return {
    target: [x, y, z],
    distance: clamp(Math.exp(distance), 0.2, 50),
    azimuthDeg: wrapDeg(azimuthDeg),
    elevationDeg,
    fovDeg,
  }
}
