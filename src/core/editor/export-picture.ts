import { isEmpty } from 'lodash-es'

import type { PixelSize } from '../media/geometry'
import { paintStep } from './colors'
import { effectValues } from './effects'
import { alphaSteps, blurSteps, flashSteps } from './export-fades'
import { finishSteps } from './export-finish'
import { type GraphFiles, type LiveClip, liveSteps } from './export-live'
import { type LookParams, lookSteps } from './export-look'
import { clipEdges, glitchTest, motionSteps, placeOptions } from './export-motion'
import { even, seconds, SEEK_LEAD_SEC } from './export-text'
import { motionPeak } from './motion'
import { barSigma, contentLayout, hasBars, type LayoutSizes } from './picture'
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
    return [`setpts=PTS-STARTPTS+${skip}/TB`]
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

interface BarParams {
  live: LiveClip
  index: number
  source: PictureSource
  sizes: LayoutSizes
}

/** What fills the bars, as large as the box. It is made from the picture, so it keeps its times. */
function barLayer(params: BarParams, size: PixelSize): string {
  const { live, index, source, sizes } = params
  const { clip } = live

  if (clip.fit === 'color') {
    return `scale=${size.width}:${size.height}:flags=neighbor,setsar=1,format=yuv420p,${paintStep(clip.barColor)}`
  }

  const { crop } = contentLayout({ ...clip, fit: 'fill' }, sizes)
  const cover = `crop=w=iw*${seconds(crop.width)}:h=ih*${seconds(crop.height)},scale=${size.width}:${size.height}:${matrixOptions(source)},setsar=1`
  const steps: string[] = []

  if (clipPeak(clip).barBlur > 0) {
    steps.push(
      ...liveSteps(live, {
        filter: 'gblur',
        options: (entry) => {
          return { sigma: seconds(Math.max(0.01, barSigma(entry) * size.height)) }
        },
      }),
    )
  }

  steps.push(
    ...liveSteps(live, {
      filter: 'lutyuv',
      options: (entry) => {
        const light = seconds(entry.barLight / 100)
        const color = `128+(val-128)*${light}`

        return { y: `16+(val-16)*${light}`, u: color, v: color }
      },
    }),
  )

  if (!source.hasAlpha) {
    return [cover, 'format=yuv420p', ...steps].join(',')
  }

  // Colors under see-through pixels are garbage, so the copy goes on black first.
  const under = `[be${index}]format=yuv420p,${paintStep('#000000')}[bg${index}]`

  return `${cover},format=yuva420p,split[be${index}][bf${index}];${under};[bg${index}][bf${index}]overlay,${steps.join(',')}`
}

function matrixOptions(source: PictureSource): string {
  return `in_color_matrix=${source.matrix}:out_color_matrix=bt709:out_range=tv`
}

/** The whole picture on top of its bars. */
function barSteps(params: BarParams): SizedSteps {
  const { live, index, source, sizes } = params
  const { clip } = live
  const { canvas } = sizes
  const front = contentLayout({ ...clip, fit: 'fit' }, sizes)

  const size = {
    width: even(clip.box.width * canvas.width),
    height: even(clip.box.height * canvas.height),
  }

  const frontScale = `scale=${even(front.size.width)}:${even(front.size.height)}`

  return {
    steps: [
      `split[ba${index}][bb${index}];[ba${index}]${barLayer(params, size)}[bc${index}];[bb${index}]${frontScale}:${matrixOptions(source)},setsar=1[bd${index}];[bc${index}][bd${index}]overlay=x=(W-w)/2:y=(H-h)/2`,
    ],
    size,
  }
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
  live: LiveClip
  canvas: PixelSize
}

function sizeSteps(input: PictureInput, at: SizeParams): SizedSteps {
  const { index, source } = input
  const { live, canvas } = at
  const { clip } = live
  const sizes = { canvas, source: source.size }

  if (hasBars(clip)) {
    return barSteps({ live, index, source, sizes })
  }

  const layout = contentLayout(clip, sizes)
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
    clip: drawnClip(project, cut.clip),
    fps,
    fromFrame,
    toFrame: fromFrame + Math.round(cut.lengthSec * fps),
    out: files,
  }
}

/** Draws one clip on top of everything below it. */
export function pictureChain(project: EditorProject, input: PictureInput): string[] {
  const { cut, index, source, cubePath, base, out } = input
  const live = liveClip(project, input)
  const { clip } = live
  const detail = zoomDetail(project, { clip, source })

  const canvas = {
    width: project.size.width * detail,
    height: project.size.height * detail,
  }

  const { steps, size } = sizeSteps(input, { live, canvas })
  const edges = clipEdges(project, clip)
  const look: LookParams = { live, index, size, cubePath, glitchWhen: glitchTest(edges) }
  const alpha = alphaSteps(project, live)
  const motion = motionSteps(clip, { edges, size, detail, fps: project.fps })
  const start = seconds(clip.startFrame / project.fps)
  const hasAlpha = source.hasAlpha && !hasBars(clip)

  const chain = [
    ...timeSteps(cut, project.fps),
    ...steps,
    ...colorSteps(look, hasAlpha),
    ...finishSteps(live, index),
    ...blurSteps(edges, size.height),
    ...flashSteps(edges),
  ]

  if (!isEmpty(alpha) || !isEmpty(motion)) {
    chain.push('format=yuva420p', ...alpha, ...motion)
  }

  chain.push(`setpts=PTS+${start}/TB`)

  return [
    `[${index}:v:0]${chain.join(',')}[v${index}]`,
    `[${base}][v${index}]overlay=${placeOptions(project, clip)}[${out}]`,
  ]
}
