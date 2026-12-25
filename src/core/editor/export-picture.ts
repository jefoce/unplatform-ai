import { isEmpty, isNil } from 'lodash-es'

import type { PixelSize } from '../media/geometry'
import { effectValues } from './effects'
import { alphaSteps, blurSteps, flashSteps } from './export-fades'
import { finishSteps } from './export-finish'
import type { GraphFiles, LiveClip } from './export-live'
import { type LookParams, lookSteps } from './export-look'
import { placeOptions, poseSteps } from './export-motion'
import { even, seconds, SEEK_LEAD_SEC, wholeTime } from './export-text'
import { isWarped, warpSteps } from './export-warp'
import { motionPeak } from './motion'
import { contentLayout } from './picture'
import { clipPeak } from './setting-points'
import { drawnClip } from './title-layout'
import type { EditorClip, EditorProject } from './types'

const TO_VIDEO = 'scale=out_color_matrix=bt709:out_range=tv'

/** What the graph needs to know about one picture file. */
export interface PictureSource {
  size: PixelSize

  /** Color matrix of the file, `auto` when it says so itself. */
  matrix: string

  /** PNG and title pictures may be see-through. */
  hasAlpha: boolean
}

/** The part of a clip that one render needs. */
export interface ClipCut {
  clip: EditorClip

  /** Clip seconds left out at the start. */
  skipSec: number
  lengthSec: number

  /** Source second of the first used frame. */
  inSec: number
}

export interface PictureInput {
  cut: ClipCut
  index: number
  source: PictureSource
  cubePath: string | null

  /** Color table of the grade. */
  gradePath: string | null

  /** Input with the gray picture of the mask. */
  maskIndex: number | null

  /** Text files this clip needs are added here. */
  files: GraphFiles

  /** Label of the picture below. */
  base: string

  /** Label of the result. */
  out: string
}

/** Frames keep their clip time, also when a window starts in the middle of the clip. */
function timeSteps(cut: ClipCut, fps: number): string[] {
  const { clip, skipSec, inSec } = cut
  const skip = seconds(skipSec)

  if (clip.kind !== 'video') {
    return [`setpts=${wholeTime(`PTS-STARTPTS+${skip}/TB`)}`]
  }

  const lead = seconds(Math.min(inSec, SEEK_LEAD_SEC))

  return [
    `trim=start=${lead}`,
    `setpts=(PTS-${lead}/TB)/${seconds(clip.speed)}+${skip}/TB`,
    `fps=${fps}:start_time=${skip}`,
  ]
}

interface SizedSteps {
  steps: string[]
  size: PixelSize
}

function matrixOptions(source: PictureSource): string {
  return `in_color_matrix=${source.matrix}:out_color_matrix=bt709:out_range=tv`
}

/** Largest side of a picture that is kept bigger for a zoom. */
const DETAIL_EDGE_MAX = 4096

interface DetailParams {
  clip: EditorClip
  source: PictureSource
}

/** How much larger than its place a picture is prepared, so zooming in stays sharp. */
function zoomDetail(project: EditorProject, picture: DetailParams): number {
  const { clip, source } = picture
  const wanted = motionPeak(clip) * (1 + effectValues(clipPeak(clip).effects).slowZoom)
  const { size, crop } = contentLayout(clip, { canvas: project.size, source: source.size })
  const spare = (source.size.width * crop.width) / size.width
  const room = DETAIL_EDGE_MAX / Math.max(size.width, size.height)

  return Math.max(1, Math.min(wanted, spare, room))
}

interface SizeParams {
  clip: EditorClip
  source: PictureSource
  canvas: PixelSize
}

function sizeSteps(params: SizeParams): SizedSteps {
  const { clip, source, canvas } = params
  const layout = contentLayout(clip, { canvas, source: source.size })
  const size = { width: even(layout.size.width), height: even(layout.size.height) }
  const steps: string[] = []

  if (layout.crop.width < 1 || layout.crop.height < 1) {
    steps.push(`crop=w=iw*${seconds(layout.crop.width)}:h=ih*${seconds(layout.crop.height)}`)
  }

  steps.push(
    `scale=${size.width}:${size.height}:${matrixOptions(source)}`,
    // The table filter and the final frame both read the matrix from here on.
    'setsar=1',
  )

  return { steps, size }
}

/** Runs the look on the colors only and puts the alpha plane back. */
function lookWithAlpha(index: number, look: string[]): string {
  const [all, colors, alpha, done] = ['la', 'lb', 'lc', 'ld'].map((name) => {
    return `[${name}${index}]`
  })

  return [
    `format=gbrap,split${all}${colors}`,
    `${all}alphaextract${alpha}`,
    `${colors}format=gbrp,${look.join(',')}${done}`,
    `${done}${alpha}alphamerge,${TO_VIDEO},format=yuva420p`,
  ].join(';')
}

function colorSteps(params: LookParams, hasAlpha: boolean): string[] {
  const look = lookSteps(params)

  const format = hasAlpha ? 'format=yuva420p' : 'format=yuv420p'

  if (isEmpty(look)) {
    return [format]
  }

  if (hasAlpha) {
    return [lookWithAlpha(params.index, look)]
  }

  return ['scale=in_color_matrix=bt709', 'format=gbrp', ...look, TO_VIDEO, 'format=yuv420p']
}

/** The clip as it is drawn, with the frames of this render. */
function liveClip(project: EditorProject, input: PictureInput): LiveClip {
  const { cut, files } = input
  const { fps } = project
  const fromFrame = Math.round(cut.skipSec * fps)

  return {
    project,
    clip: drawnClip(project, cut.clip),
    fps,
    fromFrame,
    toFrame: fromFrame + Math.round(cut.lengthSec * fps),
    out: files,
  }
}

interface MaskParams {
  index: number
  maskIndex: number
  size: PixelSize
  skipSec: number
  hasAlpha: boolean
}

/** Cuts the finished picture, so effects never blur or bend the edge of the mask. */
function maskStep(params: MaskParams): string {
  const { index, maskIndex, size, skipSec, hasAlpha } = params

  const [picture, mask, copy, alpha, both] = ['za', 'zb', 'zc', 'zd', 'ze'].map((name) => {
    return `[${name}${index}]`
  })

  const time = wholeTime(`PTS-STARTPTS+${seconds(skipSec)}/TB`)
  const shape = `[${maskIndex}:v:0]scale=${size.width}:${size.height},format=gray,setpts=${time}${mask}`

  if (!hasAlpha) {
    return `format=yuva420p${picture};${shape};${picture}${mask}alphamerge`
  }

  return [
    `format=yuva420p,split${picture}${copy}`,
    `${copy}alphaextract${alpha}`,
    shape,
    `${alpha}${mask}blend=all_mode=multiply${both}`,
    `${picture}${both}alphamerge`,
  ].join(';')
}

/** Draws one clip on top of everything below it. */
export function pictureChain(project: EditorProject, input: PictureInput): string[] {
  const { cut, index, source, cubePath, gradePath, maskIndex, base, out } = input
  const live = liveClip(project, input)
  const { clip } = live
  const detail = zoomDetail(project, { clip, source })

  const canvas = {
    width: project.size.width * detail,
    height: project.size.height * detail,
  }

  const { steps, size } = sizeSteps({ clip, source, canvas })
  const look: LookParams = { live, index, size, cubePath, gradePath }
  const alpha = alphaSteps(live)
  const isMoving = isWarped(project, clip)
  let motion = poseSteps(clip, { size, detail })

  if (isMoving) {
    motion = warpSteps({ project, clip, size, detail, fromFrame: live.fromFrame })
  }

  const start = seconds(clip.startFrame / project.fps)

  const chain = [
    ...timeSteps(cut, project.fps),
    ...steps,
    ...colorSteps(look, source.hasAlpha),
    ...finishSteps(live, index),
    ...blurSteps({ live, height: size.height }),
    ...flashSteps(live),
  ]

  if (!isNil(maskIndex)) {
    chain.push(
      maskStep({ index, maskIndex, size, skipSec: cut.skipSec, hasAlpha: source.hasAlpha }),
    )
  }

  if (!isEmpty(alpha) || !isEmpty(motion)) {
    chain.push('format=yuva420p', ...alpha, ...motion)
  }

  chain.push(`setpts=${wholeTime(`PTS+${start}/TB`)}`)

  return [
    `[${index}:v:0]${chain.join(',')}[v${index}]`,
    `[${base}][v${index}]overlay=${placeOptions(project, { clip, isWarped: isMoving })}[${out}]`,
  ]
}
