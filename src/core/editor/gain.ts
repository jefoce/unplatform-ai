import { isNil } from 'lodash-es'

import type { EditorClip, VolumePoint } from './types'

function sorted(points: readonly VolumePoint[]): VolumePoint[] {
  return points.toSorted((a, b) => {
    return a.frame - b.frame
  })
}

/** Gain of the volume line at a clip frame. Straight between points, flat outside. */
export function lineGainAt(points: readonly VolumePoint[], frame: number): number {
  const line = sorted(points)
  const [first] = line

  if (isNil(first)) {
    return 1
  }

  if (frame <= first.frame) {
    return first.gain
  }

  for (const [index, point] of line.entries()) {
    const next = line[index + 1]

    if (isNil(next)) {
      return point.gain
    }

    if (frame < next.frame) {
      const share = (frame - point.frame) / (next.frame - point.frame)

      return point.gain + (next.gain - point.gain) * share
    }
  }

  return 1
}

export interface ClipFades {
  inFrames: number
  outFrames: number
}

/** How far a fade is open, 0 to 1, that many frames from the clip edge. */
export function fadeShare(framesFromEdge: number, fadeFrames: number): number {
  if (fadeFrames <= 0) {
    return 1
  }

  return Math.min(1, Math.max(0, framesFromEdge / fadeFrames))
}

interface ClipGainParams {
  clip: EditorClip
  fades: ClipFades
  frame: number
}

function fadeGain(params: ClipGainParams): number {
  const { clip, fades, frame } = params
  const left = clip.durationFrames - frame

  return fadeShare(frame, fades.inFrames) * fadeShare(left, fades.outFrames)
}

/** Loudness of one clip at a clip frame: clip volume, points and fades. */
export function clipGainAt(params: ClipGainParams): number {
  return params.clip.volume * lineGainAt(params.clip.volumePoints, params.frame) * fadeGain(params)
}

function number(value: number): string {
  return String(Number(value.toFixed(5)))
}

/**
 * The volume line as an ffmpeg expression over `t`, clip seconds.
 * Nested from the end, so every segment tests only its own upper edge.
 */
export function gainExpression(points: readonly VolumePoint[], fps: number): string | null {
  let next: VolumePoint | null = null
  let expression = ''

  for (const point of sorted(points).toReversed()) {
    if (isNil(next)) {
      expression = number(point.gain)
    } else {
      const start = point.frame / fps
      const end = next.frame / fps
      const slope = (next.gain - point.gain) / Math.max(end - start, 0.0001)
      const segment = `${number(point.gain)}+(t-${number(start)})*(${number(slope)})`

      expression = `if(lt(t,${number(end)}),${segment},${expression})`
    }

    next = point
  }

  if (isNil(next)) {
    return null
  }

  return `if(lt(t,${number(next.frame / fps)}),${number(next.gain)},${expression})`
}
