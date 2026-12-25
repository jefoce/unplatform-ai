import { isEmpty, isNil, pick, range } from 'lodash-es'

import type { PixelSize } from '../media/geometry'
import { clipEndFrame, projectFrames } from './timeline-math'
import { type EditorClip, type EditorProject, REST_PICTURE } from './types'

export const PREVIEW_MODES = ['performance', 'quality'] as const

export type PreviewMode = (typeof PREVIEW_MODES)[number]

/** Long side of the picture while previewing. */
export const PREVIEW_EDGE = { performance: 960, quality: 1920 } satisfies Record<
  PreviewMode,
  number
>

/** Length of one piece. Short pieces mean that an edit throws little away. */
const PIECE_SEC = 4

/** Extra frames before a piece. Its player runs through them hidden, so the joint is smooth. */
const LEAD_SEC = 0.5

/** Fields that change the picture. Volume and names must not cause a new render. */
const PICTURE_FIELDS = [
  'id',
  'sourceRef',
  'kind',
  'startFrame',
  'durationFrames',
  'sourceInSec',
  'speed',
  'fadeInFrames',
  'fadeOutFrames',
  'transition',
  'box',
  'fit',
  'opacity',
  'motion',
  'motionBlur',
  'lines',
  'mask',
  'grade',
  'look',
  'lookAmount',
  'adjust',
  'effects',
  'title',
] as const satisfies readonly (keyof EditorClip)[]

const BACKGROUND_FIELDS = [
  'background',
  'backgroundKind',
  'backgroundBlur',
  'backgroundLight',
] as const satisfies readonly (keyof EditorProject)[]

/** A finished part of the timeline that can be kept in memory. Same key, same picture. */
export interface PreviewPiece {
  key: string
  fromFrame: number
  toFrame: number
  leadFrames: number
}

export function previewSize(size: PixelSize, mode: PreviewMode): PixelSize {
  const scale = Math.min(1, PREVIEW_EDGE[mode] / Math.max(size.width, size.height))

  return {
    width: Math.round((size.width * scale) / 2) * 2,
    height: Math.round((size.height * scale) / 2) * 2,
  }
}

/** Longest render the preview asks for: one piece and its lead. */
export function pieceFramesMax(fps: number): number {
  return PIECE_SEC * fps + Math.round(LEAD_SEC * fps)
}

type PieceSpan = Pick<PreviewPiece, 'fromFrame' | 'toFrame'>

/**
 * What a clip adds to the picture of one piece. Of an hour of captions only the few in the piece
 * count, so an edit of one caption renders one piece again.
 */
function pictureOf(clip: EditorClip, span: PieceSpan): Partial<EditorClip> {
  const picture = pick(clip, PICTURE_FIELDS)
  const { title } = clip

  if (isNil(title) || isEmpty(title.cues)) {
    return picture
  }

  const cues = title.cues.filter((cue) => {
    const start = clip.startFrame + cue.frame

    return start < span.toFrame && clip.startFrame + cue.endFrame > span.fromFrame
  })

  return { ...picture, title: { ...title, cues } }
}

/** Splits the timeline into pieces. Parts without a picture are left out. */
export function previewPieces(project: EditorProject, mode: PreviewMode): PreviewPiece[] {
  const total = projectFrames(project)
  const length = PIECE_SEC * project.fps
  const size = previewSize(project.size, mode)

  const pictures = project.clips.filter((clip) => {
    return clip.kind !== 'audio'
  })

  return range(0, total, length).flatMap((fromFrame) => {
    const toFrame = Math.min(total, fromFrame + length)
    const leadFrames = Math.min(fromFrame, Math.round(LEAD_SEC * project.fps))

    const used = pictures.filter((clip) => {
      return clip.startFrame < toFrame && clipEndFrame(clip) > fromFrame - leadFrames
    })

    if (isEmpty(used)) {
      return []
    }

    // A clip also changes when its neighbor starts another transition, and that one may lie outside.
    const parts = used.map((clip) => {
      const place = project.tracks.findIndex((track) => {
        return track.id === clip.trackId
      })

      return [place, pictureOf(clip, { fromFrame: fromFrame - leadFrames, toFrame })]
    })

    const back = pick(project, BACKGROUND_FIELDS)
    const key = JSON.stringify([size, back, project.fps, fromFrame, toFrame, parts])

    return [{ key, fromFrame, toFrame, leadFrames }]
  })
}

interface PiecePlace {
  id: string
  fps: number
  size: PixelSize
}

/** The piece as a plain clip, so the normal player code can run it. */
export function pieceClip(piece: PreviewPiece, at: PiecePlace): EditorClip {
  const { id, fps, size } = at

  return {
    id,
    trackId: '',
    label: '',
    sourceRef: '',
    kind: 'video',
    startFrame: piece.fromFrame,
    durationFrames: piece.toFrame - piece.fromFrame,
    sourceInSec: piece.leadFrames / fps,
    sourceDurationSec: null,
    sourceSize: size,
    hasAudio: false,
    speed: 1,
    volume: 1,
    volumePoints: [],
    fadeInFrames: 0,
    fadeOutFrames: 0,
    ...REST_PICTURE,
    beats: [],
  }
}
