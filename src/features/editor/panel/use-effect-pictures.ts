'use client'

import { useEffect, useEffectEvent, useState } from 'react'
import { isEmpty, isNil } from 'lodash-es'

import { EFFECT_IDS } from '@/core/editor/effects'
import { LOOK_IDS } from '@/core/editor/looks'
import { clipPicture } from '@/core/editor/picture'
import {
  type EditorClip,
  type EditorProject,
  EditorProjectSchema,
  FULL_BOX,
  NO_ADJUST,
} from '@/core/editor/types'
import { thumbUrl } from '@/lib/api/media-urls'

import { Compositor } from '../preview/compositor'

const TILE_SIZE = { width: 128, height: 72 }
const THUMB_WIDTH = 240

/** Strong enough to read on a small tile. */
const TILE_AMOUNT = 85

/** Browsers allow few WebGL contexts, so every tile shares one. */
let tiles: Compositor | null = null
let tileCanvas: HTMLCanvasElement | null = null

function tileCompositor(): Compositor {
  tileCanvas ??= document.createElement('canvas')
  tiles ??= new Compositor(tileCanvas)
  tiles.resize(TILE_SIZE)

  return tiles
}

function tileProject(clip: EditorClip): EditorProject {
  return EditorProjectSchema.parse({
    id: '00000000-0000-4000-8000-000000000000',
    name: 'Tile',
    size: TILE_SIZE,
    fps: 30,
    tracks: [{ id: 'V1', kind: 'video' }],
    clips: [clip],
  })
}

function drawTiles(source: EditorClip, image: HTMLImageElement): Record<string, string> {
  const compositor = tileCompositor()
  const size = { width: image.naturalWidth, height: image.naturalHeight }
  const pictures: Record<string, string> = {}

  const plain: EditorClip = {
    ...source,
    trackId: 'V1',
    startFrame: 0,
    durationFrames: 30,
    fadeInFrames: 0,
    fadeOutFrames: 0,
    volumePoints: [],
    box: FULL_BOX,
    fit: 'fill',
    opacity: 100,
    motion: [],
    grade: null,
    mask: null,
    look: 'none',
    lookAmount: 100,
    adjust: NO_ADJUST,
    effects: [],
  }

  const draw = (key: string, clip: EditorClip): void => {
    const project = tileProject(clip)
    // The end shows a slow zoom best. Zero seconds is inside a glitch burst.
    const frame = key === 'effect:slow-zoom' ? 29 : 0
    const picture = clipPicture(project, { clip, frame })

    compositor.clear(project.background)

    compositor.draw({
      project,
      clip,
      picture,
      frame: { image, size, version: image.src },
      timeSec: 0,
      table: null,
      film: null,
    })

    pictures[key] = tileCanvas?.toDataURL('image/jpeg', 0.8) ?? ''
  }

  for (const look of LOOK_IDS) {
    draw(`look:${look}`, { ...plain, look })
  }

  for (const id of EFFECT_IDS) {
    draw(`effect:${id}`, { ...plain, effects: [{ id, amount: TILE_AMOUNT }] })
  }

  return pictures
}

/** Tile pictures of one source, drawn with the same code as the preview. */
export function useEffectPictures(clip: EditorClip | null): Record<string, string> {
  const [pictures, setPictures] = useState<Record<string, string>>({})
  const isSound = clip?.kind === 'audio'
  const source = clip?.sourceRef ?? ''
  // Titles and sound have nothing to style.
  const ref = isSound ? '' : source

  // The tiles depend on the source only. Redrawing them on every slider move would be waste.
  const drawPictures = useEffectEvent((image: HTMLImageElement) => {
    if (!isNil(clip)) {
      setPictures(drawTiles(clip, image))
    }
  })

  useEffect(() => {
    if (isEmpty(ref)) {
      return
    }

    const image = new Image()

    const handleLoad = () => {
      drawPictures(image)
    }

    image.addEventListener('load', handleLoad)
    image.src = thumbUrl({ ref, w: THUMB_WIDTH })

    return () => {
      image.removeEventListener('load', handleLoad)
    }
  }, [ref])

  return pictures
}
