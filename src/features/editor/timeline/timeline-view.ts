'use client'

import { create } from 'zustand'

import type { EditorTrack } from '@/core/editor/types'

import { useEditorStore } from '../editor-store'

/** Pixels per second. */
export const ZOOM_MIN = 4
export const ZOOM_MAX = 480
const ZOOM_START = 60

const HEIGHT_START = 300
const HEIGHT_MIN = 150
const HEIGHT_MAX = 640

/** Row heights in pixels. */
export const VIDEO_ROW = 56
export const AUDIO_ROW = 48
export const RULER_HEIGHT = 24
export const HEAD_WIDTH = 116

/** Distance of every track from the top of the first one. */
export function rowTops(rows: readonly EditorTrack[]): Map<string, number> {
  const tops = new Map<string, number>()
  let top = 0

  for (const track of rows) {
    const height = track.kind === 'video' ? VIDEO_ROW : AUDIO_ROW

    tops.set(track.id, top)
    top += height
  }

  return tops
}

interface TimelineViewState {
  zoom: number

  /** Height of the whole timeline in pixels. */
  height: number
  setHeight: (height: number) => void
  setZoom: (zoom: number) => void
  zoomBy: (factor: number) => void
}

function clampZoom(zoom: number): number {
  return Math.min(Math.max(zoom, ZOOM_MIN), ZOOM_MAX)
}

export const useTimelineView = create<TimelineViewState>((set) => {
  return {
    zoom: ZOOM_START,
    height: HEIGHT_START,
    setHeight: (height) => {
      set({ height: Math.min(Math.max(height, HEIGHT_MIN), HEIGHT_MAX) })
    },
    setZoom: (zoom) => {
      useEditorStore.getState().stopGliding()
      set({ zoom: clampZoom(zoom) })
    },
    zoomBy: (factor) => {
      useEditorStore.getState().stopGliding()

      set((state) => {
        return { zoom: clampZoom(state.zoom * factor) }
      })
    },
  }
})
