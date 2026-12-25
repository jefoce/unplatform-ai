import type { EditorClip, VolumePoint } from './types'
import { lineText, valueAt, type ValuePoint } from './value-line'

function valuePoints(points: readonly VolumePoint[]): ValuePoint[] {
  return points.map(({ frame, gain }) => {
    return { frame, value: gain }
  })
}

/** Gain of the volume line at a clip frame. It glides like every other line, flat outside. */
export function lineGainAt(points: readonly VolumePoint[], frame: number): number {
  return valueAt(valuePoints(points), frame) ?? 1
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

/** The volume line as an ffmpeg expression over `t`, clip seconds. */
export function gainExpression(points: readonly VolumePoint[], fps: number): string | null {
  return lineText(valuePoints(points), { fps, time: 't' })
}
