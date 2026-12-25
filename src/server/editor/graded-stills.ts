import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

import { motionPeak } from '@/core/editor/motion'
import { FILM_FPS, filmFrame, STILL_FILM_FRAMES } from '@/core/grade/film-time'
import { engineGradeOf, stillGrade } from '@/core/grade/grade'
import type { PixelSize } from '@/core/media/geometry'

import sharp, { SHARP_INPUT_OPTIONS, sharpQueue } from '../media/sharp'
import { gradeFrames } from '../tools/grade/grade-frames'
import { runGradeImage } from '../tools/grade/image'
import {
  type GradedClip,
  gradedClip,
  type GradeJob,
  type JobParams,
  SPARE_FRAMES,
} from './grade-job'

/** Pictures that zoom in are prepared larger, up to this much. */
const ZOOM_MAX = 2

/** One picture whose effects stand still. */
export async function gradeStill(params: JobParams): Promise<GradedClip> {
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

  return { clip: gradedClip(clip), source: { ...source, path: file } }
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

/** A second name for one file. Some disks have no hard links, there it is a copy. */
async function repeatFile(from: string, to: string): Promise<void> {
  try {
    await fs.link(from, to)
  } catch {
    await fs.copyFile(from, to)
  }
}

/** A picture with grain or shake turns into a numbered list with one picture per clip frame. */
export async function gradeMovingStill(params: JobParams): Promise<GradedClip> {
  const { project, job, index, dir, signal, onPlan, onFrame } = params
  const { clip, cut, source, grade } = job
  const { fps } = project
  const { data, size } = await stillPixels(job, project.size)
  const frameCount = stillFrames(job, fps)

  onPlan(frameCount)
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
    frames: copies(data, frameCount),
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

    signal.throwIfAborted()
    await repeatFile(nameOf(`film-${film % STILL_FILM_FRAMES}`), nameOf(frame))
  }

  return {
    clip: gradedClip(clip),
    source: { ...source, path: path.join(folder, '%06d.png'), size, listFrom: firstFrame },
  }
}

/** Different film frames a picture shows, before they repeat. */
function stillFrames(job: Pick<GradeJob, 'cut'>, fps: number): number {
  const { lengthSec } = job.cut
  const shown = Math.ceil((lengthSec + SPARE_FRAMES / fps) * FILM_FPS) + 1

  return Math.min(STILL_FILM_FRAMES, shown)
}
