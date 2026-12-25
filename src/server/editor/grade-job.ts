import 'server-only'

import type { ClipCut } from '@/core/editor/export-picture'
import type { ExportSource, FrameSpan } from '@/core/editor/export-plan'
import type { EditorClip, EditorProject } from '@/core/editor/types'
import type { Grade } from '@/core/grade/grade'

export interface GradeSourcesParams {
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

export interface GradedClip {
  clip: EditorClip
  source: ExportSource
}

export interface GradeJob {
  clip: EditorClip
  cut: ClipCut
  source: ExportSource
  grade: Grade

  /** Length on the timeline. A clip counts for the progress by it. */
  weight: number
}

export interface JobParams extends Omit<GradeSourcesParams, 'sources' | 'onProgress'> {
  job: GradeJob
  index: number

  /** Pictures this clip needs, known once its file is read. */
  onPlan: (frameCount: number) => void
  onFrame: () => void
}

/** Frames read past the end, so rounding never leaves the last picture out. */
export const SPARE_FRAMES = 2

/** The picture of the clip has its film and lens effects now, and only the rest is left to do. */
export function gradedClip(clip: EditorClip): EditorClip {
  return { ...clip, grade: null }
}
