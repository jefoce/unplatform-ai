'use client'

import { type EditorClip } from '@/core/editor/types'

import { usePlaybackStore } from './playback-store'

/** Playhead as a frame of a clip, kept inside the clip. */
export function useClipFrame(clip: EditorClip, fps: number): number {
  return usePlaybackStore((state) => {
    const frame = Math.round(state.timeSec * fps) - clip.startFrame

    return Math.min(Math.max(frame, 0), clip.durationFrames - 1)
  })
}
