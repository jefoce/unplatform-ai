import { isNonEmptyString } from './guards'
import type { VideoPreset } from './presets/video/types'
import type { FrameSlots } from './types'

interface NormalizeFramesParams {
  frames: FrameSlots
  preset: VideoPreset
  notes: string[]
}

/** The track stands on its own, so it stays when there is no start frame. */
export function normalizeFrames(params: NormalizeFramesParams): FrameSlots {
  const { frames, preset, notes } = params
  const images = normalizeFrameImages(params)

  if (!isNonEmptyString(frames.audio)) {
    return images
  }

  if (preset.frames.audio !== true) {
    notes.push(`Audio track not supported by ${preset.title}`)

    return images
  }

  return { ...images, audio: frames.audio }
}

function normalizeFrameImages(params: NormalizeFramesParams): FrameSlots {
  const { frames, preset, notes } = params
  const hasStart = isNonEmptyString(frames.start)
  const hasEnd = isNonEmptyString(frames.end)

  if (!preset.frames.start) {
    if (hasStart || hasEnd) {
      notes.push(`Frames not supported by ${preset.title}`)
    }

    return { start: null, end: null }
  }

  if (!hasStart) {
    if (hasEnd) {
      notes.push('End frame removed without a start frame')
    }

    return { start: null, end: null }
  }

  if (!preset.frames.end) {
    if (hasEnd) {
      notes.push(`End frame not supported by ${preset.title}`)
    }

    return { start: frames.start, end: null }
  }

  if (!hasEnd) {
    return { start: frames.start, end: null }
  }

  return { start: frames.start, end: frames.end }
}
