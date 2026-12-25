'use client'

import type { EngineGrade } from '@/core/grade/grade'
import type { PixelSize } from '@/core/media/geometry'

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

/** Not part of the bundle: `public/grade` holds the files the preview worker runs as well. */
export async function loadFilmParts(): Promise<FilmEngine> {
  const parts = await Promise.all(
    PARTS.map((part) => {
      return import(/* turbopackIgnore: true */ `/grade/${part}.mjs`) as Promise<object>
    }),
  )

  return Object.assign({}, ...parts) as FilmEngine
}
