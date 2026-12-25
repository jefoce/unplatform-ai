import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { range } from 'lodash-es'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { glitchLevel, pulseZoom, slowZoom, strobeLevel } from '@/core/editor/effects'
import type { ExportSource } from '@/core/editor/export-plan'
import { clipPicture } from '@/core/editor/picture'
import { pieceRender, previewPieces } from '@/core/editor/preview-pieces'
import type { EditorClip } from '@/core/editor/types'
import { ffmpegPath } from '@/server/media/ffmpeg-path'

import { editorClip as clip, editorProject as project } from './helpers/editor-project'
import { renderFrames } from './helpers/render-frames'

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'upai-even-'))
const bin = ffmpegPath()
const SIZE = { width: 640, height: 360 }
const BOX = 120

beforeAll(async () => {
  const box = await sharp({
    create: { width: BOX, height: BOX, channels: 3, background: '#ffffff' },
  })
    .png()
    .toBuffer()

  await sharp({ create: { ...SIZE, channels: 3, background: '#000000' } })
    .composite([{ input: box, left: 260, top: 120 }])
    .png()
    .toFile(path.join(root, 'box.png'))
})

afterAll(async () => {
  await fs.rm(root, { recursive: true, force: true })
})

interface Miss {
  place: number
  zoom: number
}

/** Largest difference between a rendered movement and the one the player draws. */
async function largestMiss(patch: Partial<EditorClip>): Promise<Miss> {
  const entry = clip({ kind: 'image', durationFrames: 48, sourceSize: SIZE, ...patch })
  const scene = { ...project([entry]), size: SIZE }

  const source: ExportSource = {
    path: path.join(root, 'box.png'),
    hasAudio: false,
    isMono: false,
    size: SIZE,
    matrix: 'auto',
    hasAlpha: true,
  }

  const frames = await renderFrames({ bin, project: scene, sources: { one: source }, dir: root })

  const misses = frames.map((frame, index) => {
    const picture = clipPicture(scene, { clip: entry, frame: index })

    return {
      place: Math.hypot(
        frame.x - picture.centerX * SIZE.width,
        frame.y - picture.centerY * SIZE.height,
      ),
      zoom: Math.abs(Math.sqrt(frame.area) - picture.scale * entry.box.width * BOX),
    }
  })

  return {
    place: Math.max(
      ...misses.map((miss) => {
        return miss.place
      }),
    ),
    zoom: Math.max(
      ...misses.map((miss) => {
        return miss.zoom
      }),
    ),
  }
}

const START = { frame: 0, x: 0, y: 0, zoom: 1, turn: 0 }
const SLOW = [START, { frame: 47, x: 0.02, y: 0.01, zoom: 1.06, turn: 0 }]

/** Parts of a pixel. Whole pixels would miss by more than one. */
const PLACE_MAX = 0.1
const ZOOM_MAX = 0.3

describe('movement in the export', () => {
  it.each<[string, Partial<EditorClip>]>([
    ['a slow pan and zoom', { motion: SLOW }],
    ['a turn', { motion: [START, { frame: 47, x: 0.02, y: 0.01, zoom: 1.06, turn: 8 }] }],
    ['a small picture', { motion: SLOW, box: { x: 0.5, y: 0.1, width: 0.5, height: 0.5 } }],
    ['a zoom out', { motion: [START, { ...START, frame: 47, zoom: 0.8 }] }],
    ['the slow zoom effect', { effects: [{ id: 'slow-zoom', amount: 30 }] }],
    ['a pulse', { effects: [{ id: 'pulse', amount: 50 }] }],
    ['a shake', { effects: [{ id: 'shake', amount: 50 }] }],
  ])('follows %s by parts of a pixel', async (_, patch) => {
    const { place, zoom } = await largestMiss(patch)

    expect(place).toBeLessThan(PLACE_MAX)
    expect(zoom).toBeLessThan(ZOOM_MAX)
  })
})

/** Largest step between two frames, for a curve that should have no edge. */
function largestStep(at: (share: number) => number): number {
  const values = range(0, 241).map((index) => {
    return at(index / 240)
  })

  return Math.max(
    ...values.slice(1).map((value, index) => {
      return Math.abs(value - (values[index] ?? 0))
    }),
  )
}

describe('light and strength over time', () => {
  it('swells in and out without an edge', () => {
    expect(
      largestStep((sec) => {
        return pulseZoom(1, sec)
      }),
    ).toBeLessThan(0.08)

    expect(largestStep(strobeLevel)).toBeLessThan(0.1)
    expect(largestStep(glitchLevel)).toBeLessThan(0.1)
    expect(slowZoom(0.3, 0.001)).toBeCloseTo(1, 5)
    expect(slowZoom(0.3, 1)).toBeCloseTo(1.3, 5)
  })
})

describe('a finished piece', () => {
  it('gets twice the frames while something moves', () => {
    const still = project([clip({})])
    const moving = project([clip({ motion: SLOW })])
    const [quiet] = previewPieces(still, 'performance')
    const [busy] = previewPieces(moving, 'performance')

    expect(quiet && pieceRender(still, quiet)).toMatchObject({ fromFrame: 0, toFrame: 48 })

    expect(busy && pieceRender(moving, busy)).toMatchObject({
      project: { fps: 48 },
      fromFrame: 0,
      toFrame: 96,
    })
  })
})
