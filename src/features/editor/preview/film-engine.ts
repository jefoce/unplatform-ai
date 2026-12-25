'use client'

import { isNil } from 'lodash-es'

import type { EngineGrade } from '@/core/grade/grade'
import type { PixelSize } from '@/core/media/geometry'
import { toastError } from '@/lib/notify'

interface LensRay {
  bend: number
  zoom: number
}

interface FrameShift {
  shiftX: number
  shiftY: number
}

interface FilmGate {
  frame: number

  /** Short side of the picture. */
  short: number
  weave: number
}

interface DustFilm {
  frame: number
  size: PixelSize
  dust: number
}

interface TileOffset {
  x: number
  y: number
}

interface DustSpot {
  x: number
  y: number
  radius: number
  light: number
}

type LensSettings = Pick<EngineGrade, 'distortion' | 'aberration'> & FrameShift

/**
 * Parts of the Grade engine that the preview needs on the page. They are the files the render
 * uses, so chance and movement are the same in both.
 */
export interface FilmEngine {
  lensRays: (lens: LensSettings, size: PixelSize) => readonly [LensRay, LensRay, LensRay]
  weaveShift: (gate: FilmGate) => FrameShift
  flickerGain: (frame: number, flicker: number) => number
  dustSpots: (film: DustFilm) => DustSpot[]
  grainTile: (cell: number) => Float32Array
  grainOffset: (frame: number) => TileOffset
  edgeSigma: (edgeBlur: number) => number
  SPOT_COVER: number
  TILE_SIDE: number
  HALATION_SIGMA: number
  BLOOM_SIGMA: number
  SOFTEN_SIGMA: number
}

const PARTS = ['lens', 'film', 'grain', 'light'] as const

let engine: FilmEngine | null = null
let loading: Promise<void> | null = null

async function load(): Promise<void> {
  const parts = await Promise.all(
    PARTS.map((part) => {
      // Not part of the bundle: `public/grade` holds the files the preview worker runs as well.
      return import(/* turbopackIgnore: true */ `/grade/${part}.mjs`) as Promise<object>
    }),
  )

  engine = Object.assign({}, ...parts) as FilmEngine
}

/** The engine once it is there. The first call loads it and `onReady` tells when. */
export function filmEngine(onReady: () => void): FilmEngine | null {
  loading ??= load().catch((error: unknown) => {
    loading = null
    toastError(error)
  })

  if (isNil(engine)) {
    void loading.then(onReady)
  }

  return engine
}
