import { compact, isEmpty, isNil } from 'lodash-es'

import { paintStep } from './colors'
import type { GraphFile, GraphFiles } from './export-live'
import { type ClipCut, pictureChain, type PictureSource } from './export-picture'
import {
  encoderArgs,
  type ExportFormat,
  type ExportSettings,
  hasExportPicture,
  hasExportSound,
} from './export-settings'
import { mixChain, soundChain, staticGain } from './export-sound'
import { filterNames, seconds, SEEK_LEAD_SEC, wholeTime } from './export-text'
import { clipsInOrder, projectFrames } from './timeline-math'
import type { EditorClip, EditorProject } from './types'

/** Input file facts the plan needs. The server probes them. */
export interface ExportSource extends PictureSource {
  path: string
  hasAudio: boolean
  isMono: boolean

  /** First clip frame of a numbered picture list. Null when `path` is one file. */
  listFrom?: number | null
}

export interface ExportPlan {
  args: string[]

  /** Filters the graph uses, so the server can refuse a build without them. */
  filters: string[]

  /** Text files the graph reads. */
  files: GraphFile[]
}

interface ExportPlanParams {
  project: EditorProject
  settings: ExportSettings

  /** Files by clip id. */
  sources: Record<string, ExportSource>

  /** Color tables by clip id. Clips without a look have none. */
  cubes: Record<string, string>

  /** Tables of graded clips by clip id. */
  grades: Record<string, string>

  /** Gray pictures of masks by clip id. */
  masks: Record<string, string>
  outPath: string

  /** Folder for the text files of the graph. */
  dir: string

  /** Part of the timeline to render. The export takes all of it. */
  span?: FrameSpan

  /** Encoder options of a picture without sound, in place of the format's own. */
  pictureArgs?: readonly string[]
}

export interface FrameSpan {
  fromFrame: number
  toFrame: number
}

interface CutPlace {
  fps: number
  span: FrameSpan
}

/** The used part of one clip, or null when the span does not touch it. */
export function cutClip(clip: EditorClip, at: CutPlace): ClipCut | null {
  const { fps, span } = at
  const from = Math.max(0, span.fromFrame - clip.startFrame)
  const to = Math.min(clip.durationFrames, span.toFrame - clip.startFrame)

  if (to <= from) {
    return null
  }

  return {
    clip,
    skipSec: from / fps,
    lengthSec: (to - from) / fps,
    inSec: clip.sourceInSec + (from / fps) * clip.speed,
  }
}

/** Per input. Every clip stays open, and the default cost 150 MB each on a 16-core Mac. */
const INPUT_THREADS = ['-threads', '2']

function inputArgs(project: EditorProject, input: GraphInput): string[] {
  const { cut, source } = input
  const { clip, skipSec, inSec, lengthSec: length } = cut
  const { path, listFrom } = source
  const picture = ['-framerate', String(project.fps), '-t', seconds(length), '-i', path]

  if (!isNil(listFrom)) {
    return ['-start_number', String(Math.round(skipSec * project.fps) - listFrom), ...picture]
  }

  if (clip.kind === 'image' || clip.kind === 'title') {
    return ['-loop', '1', ...picture]
  }

  const lead = Math.min(inSec, SEEK_LEAD_SEC)
  const seekSec = inSec - lead
  const args = [...INPUT_THREADS, '-t', seconds(lead + length * clip.speed), '-i', path]

  // `-ss 0` is not a no-op. It drops the first AAC frame, 21 ms.
  if (seekSec > 0) {
    return ['-ss', seconds(seekSec), ...args]
  }

  return args
}

function finishPicture(format: ExportFormat, base: string): string {
  if (format === 'gif') {
    return `[${base}]split[ga][gb];[ga]palettegen[gp];[gb][gp]paletteuse[vout]`
  }

  const pixels = format === 'mov' ? 'yuv422p10le' : 'yuv420p'

  return `[${base}]format=${pixels}[vout]`
}

interface MaskInput {
  path: string
  index: number
}

interface GraphInput {
  clip: EditorClip
  cut: ClipCut
  index: number
  source: ExportSource
  mask: MaskInput | null
}

/** Mask pictures are inputs of their own, after the inputs of all clips. */
function withMasks(inputs: GraphInput[], masks: Record<string, string>): GraphInput[] {
  let index = inputs.length

  return inputs.map((input) => {
    const path = masks[input.clip.id]

    if (isNil(path)) {
      return input
    }

    index += 1

    return { ...input, mask: { path, index: index - 1 } }
  })
}

function maskArgs(project: EditorProject, input: GraphInput): string[] {
  const { mask, cut } = input

  if (isNil(mask)) {
    return []
  }

  const length = seconds(cut.lengthSec)

  return ['-loop', '1', '-framerate', String(project.fps), '-t', length, '-i', mask.path]
}

function spanOf(params: ExportPlanParams): FrameSpan {
  return params.span ?? { fromFrame: 0, toFrame: projectFrames(params.project) }
}

interface PictureGraph {
  inputs: GraphInput[]
  files: GraphFiles
}

function pictureGraph(params: ExportPlanParams, parts: PictureGraph): string[] {
  const { project, cubes, grades, settings } = params
  const { inputs, files } = parts
  const { width, height } = project.size
  const { fromFrame, toFrame } = spanOf(params)
  const from = seconds(fromFrame / project.fps)
  const duration = seconds((toFrame - fromFrame) / project.fps)

  // Every time in the graph is a time on the whole timeline. Only the last step moves it to zero.
  const paint = `format=yuv420p,${paintStep(project.background)}`

  const graph = [
    `color=c=black:s=${width}x${height}:r=${project.fps}:d=${duration},${paint},setpts=${wholeTime(`PTS+${from}/TB`)}[base]`,
  ]

  let base = 'base'

  for (const { clip, cut, index, source, mask } of inputs) {
    if (clip.kind === 'audio') {
      continue
    }

    const out = `s${index}`
    const cubePath = cubes[clip.id] ?? null

    const gradePath = grades[clip.id] ?? null
    const maskIndex = mask?.index ?? null

    graph.push(
      ...pictureChain(project, {
        cut,
        index,
        source,
        cubePath,
        gradePath,
        maskIndex,
        files,
        base,
        out,
      }),
    )

    base = out
  }

  return [
    ...graph,
    `[${base}]setpts=${wholeTime(`PTS-${from}/TB`)}[done]`,
    finishPicture(settings.format, 'done'),
  ]
}

function soundGraph(project: EditorProject, inputs: GraphInput[]): string[] {
  const audible = inputs.filter(({ clip, source }) => {
    return source.hasAudio && clip.hasAudio && staticGain(project, clip) > 0
  })

  const labels = audible.map(({ index }) => {
    return `[a${index}]`
  })

  const isLoud = audible.some(({ clip }) => {
    return (
      staticGain(project, clip) > 1 ||
      clip.volumePoints.some((point) => {
        return point.gain > 1
      })
    )
  })

  const mix = mixChain(project, { labels, isLoud })

  if (isNil(mix)) {
    return []
  }

  return [
    ...audible.map((input) => {
      return soundChain(project, input)
    }),
    mix,
  ]
}

/**
 * Turns a project into one ffmpeg command.
 * Everything runs in a single pass, so nothing is encoded twice.
 */
export function buildExportPlan(params: ExportPlanParams): ExportPlan {
  const { project, settings, sources, outPath, dir, pictureArgs } = params
  const files: GraphFiles = { dir, files: [] }
  const span = spanOf(params)

  const cuts = compact(
    clipsInOrder(project).map((clip) => {
      return cutClip(clip, { fps: project.fps, span })
    }),
  )

  const inputs = cuts.map((cut, index): GraphInput => {
    const { clip } = cut
    const source = sources[clip.id]

    if (isNil(source)) {
      throw new Error(`Missing source for clip ${clip.id}`)
    }

    return { clip, cut, index, source, mask: null }
  })

  const masked = withMasks(inputs, params.masks)

  const maps: string[] = []
  let pictures: string[] = []
  let sounds: string[] = []

  if (hasExportPicture(settings)) {
    pictures = pictureGraph(params, { inputs: masked, files })
    maps.push('-map', '[vout]')
  }

  if (hasExportSound(settings) && isNil(pictureArgs)) {
    sounds = soundGraph(project, inputs)
  }

  if (!isEmpty(sounds)) {
    maps.push('-map', '[aout]')
  }

  const graph = [...pictures, ...sounds]

  if (isEmpty(graph)) {
    throw new Error('This project has no sound')
  }

  const args = [
    ...inputs.flatMap((input) => {
      return inputArgs(project, input)
    }),
    ...masked.flatMap((input) => {
      return maskArgs(project, input)
    }),
    '-filter_complex',
    graph.join(';'),
    ...maps,
    '-t',
    seconds((span.toFrame - span.fromFrame) / project.fps),
    ...(pictureArgs ?? encoderArgs(settings)),
    '-y',
    outPath,
  ]

  return { args, filters: filterNames(graph), files: files.files }
}
