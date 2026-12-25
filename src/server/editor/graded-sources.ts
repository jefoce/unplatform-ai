import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

import { compact, isEmpty, isNil, sum } from 'lodash-es'

import type { ClipCut } from '@/core/editor/export-picture'
import { cutClip, type ExportSource, type FrameSpan } from '@/core/editor/export-plan'
import { motionPeak } from '@/core/editor/motion'
import { projectFrames } from '@/core/editor/timeline-math'
import type { EditorClip, EditorProject } from '@/core/editor/types'
import { FILM_FPS, filmFrame, STILL_FILM_FRAMES } from '@/core/grade/film-time'
import {
  engineGradeOf,
  type Grade,
  hasGradeEffects,
  hasMovingEffects,
  stillGrade,
} from '@/core/grade/grade'
import type { PixelSize } from '@/core/media/geometry'

import sharp, { SHARP_INPUT_OPTIONS, sharpQueue } from '../media/sharp'
import { gradeFrames } from '../tools/grade/grade-frames'
import { runGradeImage } from '../tools/grade/image'
import { probeVideo } from '../tools/video/frames'
import { openRawEncoder, readRawFrames } from '../tools/video/raw-frames'
import { probeSource } from './source-probe'

interface GradeSourcesParams {
  project: EditorProject
  sources: Record<string, ExportSource>

  /** Folder of this render. Its owner removes it. */
  dir: string
  span?: FrameSpan

  /** False for a render without sound, such as a piece of the preview. */
  hasSound: boolean
  signal: AbortSignal

  /** Share of the graded frames that are done, 0 to 1. */
  onProgress?: (share: number) => void
}

interface GradedClip {
  clip: EditorClip
  source: ExportSource
}

interface GradeJob {
  clip: EditorClip
  cut: ClipCut
  source: ExportSource
  grade: Grade
  frameCount: number
}

interface JobParams extends Omit<GradeSourcesParams, 'sources' | 'onProgress'> {
  job: GradeJob
  index: number
  onFrame: () => void
}

/** Frames read past the end, so rounding never leaves the last picture out. */
const SPARE_FRAMES = 2

/** Pictures that zoom in are prepared larger, up to this much. */
const ZOOM_MAX = 2

/** The picture of the clip has its film and lens effects now, and only the rest is left to do. */
function finished(clip: EditorClip): EditorClip {
  return { ...clip, grade: null }
}

async function gradeVideo(params: JobParams): Promise<GradedClip> {
  const { job, index, dir, hasSound, signal, onFrame } = params
  const { clip, cut, source, grade } = job
  const meta = await probeVideo(source.path)
  const { width, height, fps, color } = meta
  // Starts on a frame of the clip, so the film frames are the ones the preview shows.
  const fromSec = Math.floor(cut.inSec * fps) / fps
  const lengthSec = cut.inSec - fromSec + cut.lengthSec * clip.speed
  const frameCount = Math.ceil(lengthSec * fps) + SPARE_FRAMES
  const outPath = path.join(dir, `graded-${index}.mov`)

  const encoder = openRawEncoder({
    ...meta,
    outPath,
    sourcePath: source.path,
    shouldKeepAudio: hasSound && source.hasAudio,
    soundPart: { fromSec, lengthSec: frameCount / fps },
    signal,
  })

  try {
    await gradeFrames({
      size: { width, height },
      channels: 3,
      settings: engineGradeOf(grade),
      frames: readRawFrames({
        sourcePath: source.path,
        width,
        height,
        color,
        part: { fromSec, frameCount, fps },
        signal,
      }),
      filmFrameOf: (frame) => {
        return filmFrame(fromSec + frame / fps)
      },
      write: async (frame) => {
        await encoder.write(frame)
        onFrame()
      },
      signal,
    })

    await encoder.close()
  } catch (error) {
    await encoder.abort()

    throw error
  }

  const { matrix, size } = await probeSource(outPath)

  return {
    clip: { ...finished(clip), sourceInSec: clip.sourceInSec - fromSec },
    source: { ...source, path: outPath, matrix, size: size ?? source.size },
  }
}

async function gradeStill(params: JobParams): Promise<GradedClip> {
  const { job, index, dir, signal, onFrame } = params
  const { clip, source, grade } = job

  const output = await runGradeImage({
    sourcePath: source.path,
    settings: engineGradeOf(stillGrade(grade)),
    signal,
  })

  const file = path.join(dir, `graded-${index}.${output.ext}`)

  await fs.writeFile(file, output.data, { mode: 0o600 })
  onFrame()

  return { clip: finished(clip), source: { ...source, path: file } }
}

interface StillPixels {
  data: Buffer
  size: PixelSize
}

/** Pixels of a picture, no larger than the timeline can show. Every film frame costs its size. */
async function stillPixels(job: GradeJob, canvas: PixelSize): Promise<StillPixels> {
  const zoom = Math.min(ZOOM_MAX, motionPeak(job.clip))
  const edge = Math.round(Math.max(canvas.width, canvas.height) * zoom)

  const { data, info } = await sharpQueue.run(() => {
    return sharp(job.source.path, SHARP_INPUT_OPTIONS)
      .resize({ width: edge, height: edge, fit: 'inside', withoutEnlargement: true })
      .toColourspace('srgb')
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })
  })

  return { data, size: { width: info.width, height: info.height } }
}

/** Made one by one, because all of them together would not fit into memory. */
function* copies(data: Buffer, count: number): Generator<Buffer> {
  for (let index = 0; index < count; index += 1) {
    yield Buffer.from(data)
  }
}

/** A picture with grain or shake turns into a numbered list with one picture per clip frame. */
async function gradeMovingStill(params: JobParams): Promise<GradedClip> {
  const { project, job, index, dir, signal, onFrame } = params
  const { clip, cut, source, grade } = job
  const { fps } = project
  const { data, size } = await stillPixels(job, project.size)
  const folder = path.join(dir, `graded-${index}`)
  const firstFrame = Math.round(cut.skipSec * fps)

  const nameOf = (name: string | number): string => {
    return path.join(folder, `${String(name).padStart(6, '0')}.png`)
  }

  await fs.mkdir(folder, { recursive: true, mode: 0o700 })

  await gradeFrames({
    size,
    channels: 4,
    settings: engineGradeOf(grade),
    frames: copies(data, stillFrames(job, fps)),
    filmFrameOf: (frame) => {
      return (filmFrame(cut.skipSec) + frame) % STILL_FILM_FRAMES
    },
    write: async (frame, at) => {
      await sharpQueue.run(() => {
        return sharp(frame, { raw: { ...size, channels: 4 } })
          .png({ compressionLevel: 1 })
          .toFile(nameOf(`film-${at}`))
      })

      onFrame()
    },
    signal,
  })

  for (let frame = 0; frame < Math.ceil(cut.lengthSec * fps) + SPARE_FRAMES; frame += 1) {
    const film = filmFrame((firstFrame + frame) / fps) - filmFrame(cut.skipSec)

    await fs.link(nameOf(`film-${film % STILL_FILM_FRAMES}`), nameOf(frame))
  }

  return {
    clip: finished(clip),
    source: { ...source, path: path.join(folder, '%06d.png'), size, listFrom: firstFrame },
  }
}

/** Different film frames a picture shows, before they repeat. */
function stillFrames(job: Pick<GradeJob, 'cut'>, fps: number): number {
  const { lengthSec } = job.cut
  const shown = Math.ceil((lengthSec + SPARE_FRAMES / fps) * FILM_FPS) + 1

  return Math.min(STILL_FILM_FRAMES, shown)
}

function gradeJob(params: GradeSourcesParams, clip: EditorClip): GradeJob | null {
  const { project, sources } = params
  const { grade, kind } = clip
  const source = sources[clip.id]
  const span = params.span ?? { fromFrame: 0, toFrame: projectFrames(project) }
  const cut = cutClip(clip, { fps: project.fps, span })
  const isPicture = kind === 'video' || kind === 'image'

  if (isNil(grade) || isNil(source) || isNil(cut) || !isPicture || !hasGradeEffects(grade)) {
    return null
  }

  const job = { clip, cut, source, grade }

  if (kind === 'video') {
    return { ...job, frameCount: Math.ceil(cut.lengthSec * clip.speed * project.fps) }
  }

  if (hasMovingEffects(grade)) {
    return { ...job, frameCount: stillFrames(job, project.fps) }
  }

  return { ...job, frameCount: 1 }
}

function runJob(params: JobParams): Promise<GradedClip> {
  const { clip, grade } = params.job

  if (clip.kind === 'video') {
    return gradeVideo(params)
  }

  if (hasMovingEffects(grade)) {
    return gradeMovingStill(params)
  }

  return gradeStill(params)
}

/**
 * Renders clips whose grade has film or lens effects through the engine of the Grade tool, so
 * an export looks exactly like the tool. Only the part of the clip in the span is rendered.
 * Returns the project with those clips on their new files. Changes `sources` with them.
 */
export async function gradeSources(params: GradeSourcesParams): Promise<EditorProject> {
  const { project, sources, onProgress } = params

  const jobs = compact(
    project.clips.map((clip) => {
      return gradeJob(params, clip)
    }),
  )

  if (isEmpty(jobs)) {
    return project
  }

  const total = sum(
    jobs.map((job) => {
      return job.frameCount
    }),
  )

  const graded = new Map<string, EditorClip>()
  let done = 0

  const handleFrame = (): void => {
    done += 1
    onProgress?.(Math.min(1, done / total))
  }

  for (const [index, job] of jobs.entries()) {
    const result = await runJob({ ...params, job, index, onFrame: handleFrame })

    graded.set(job.clip.id, result.clip)
    sources[job.clip.id] = result.source
  }

  return {
    ...project,
    clips: project.clips.map((clip) => {
      return graded.get(clip.id) ?? clip
    }),
  }
}
