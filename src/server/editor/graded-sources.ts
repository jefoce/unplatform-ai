import 'server-only'

import path from 'node:path'

import { compact, isEmpty, isNil, sumBy } from 'lodash-es'

import { cutClip } from '@/core/editor/export-plan'
import { projectFrames } from '@/core/editor/timeline-math'
import type { EditorClip, EditorProject } from '@/core/editor/types'
import { FILM_FPS, filmFrame } from '@/core/grade/film-time'
import { engineGradeOf, hasGradeEffects, hasMovingEffects } from '@/core/grade/grade'

import { gradeFrames } from '../tools/grade/grade-frames'
import { probeVideo } from '../tools/video/frames'
import { openRawEncoder, readRawFrames } from '../tools/video/raw-frames'
import {
  type GradedClip,
  gradedClip,
  type GradeJob,
  type GradeSourcesParams,
  type JobParams,
  SPARE_FRAMES,
} from './grade-job'
import { gradeMovingStill, gradeStill } from './graded-stills'
import { probeSource } from './source-probe'

/**
 * Rate the clip is rendered at. Grain and shake have 24 pictures a second, also in a clip with
 * fewer, so such a clip repeats its own pictures under them. The live preview does the same.
 */
function filmRate(fps: number): number {
  return fps * Math.max(1, Math.ceil(FILM_FPS / fps - 0.01))
}

async function gradeVideo(params: JobParams): Promise<GradedClip> {
  const { job, index, dir, hasSound, signal, onPlan, onFrame } = params
  const { clip, cut, source, grade } = job
  const meta = await probeVideo(source.path)
  const { width, height, color } = meta
  const fps = filmRate(meta.fps)
  // Starts on a frame of the clip, so the film frames are the ones the preview shows.
  const fromSec = Math.floor(cut.inSec * fps) / fps
  const lengthSec = cut.inSec - fromSec + cut.lengthSec * clip.speed
  const frameCount = Math.ceil(lengthSec * fps) + SPARE_FRAMES
  const outPath = path.join(dir, `graded-${index}.mov`)

  onPlan(frameCount)

  const encoder = openRawEncoder({
    ...meta,
    fps,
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
    clip: { ...gradedClip(clip), sourceInSec: clip.sourceInSec - fromSec },
    source: { ...source, path: outPath, matrix, size: size ?? source.size },
  }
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

  return { clip, cut, source, grade, weight: cut.lengthSec }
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

  const total = sumBy(jobs, 'weight')
  const graded = new Map<string, EditorClip>()
  let finishedWeight = 0

  for (const [index, job] of jobs.entries()) {
    let planned = 1
    let done = 0

    const result = await runJob({
      ...params,
      job,
      index,
      onPlan: (frameCount) => {
        planned = frameCount
      },
      onFrame: () => {
        done += 1
        onProgress?.((finishedWeight + job.weight * Math.min(1, done / planned)) / total)
      },
    })

    finishedWeight += job.weight
    onProgress?.(finishedWeight / total)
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
