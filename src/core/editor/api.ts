import { isNil } from 'lodash-es'
import { type RefinementCtx, z } from 'zod'

import type { RecordKind } from '../feed/grid-item'
import type { Grade } from '../grade/grade'
import { EXPORT_FORMATS, ExportSettingsSchema } from './export-settings'
import { pieceFramesMax, PREVIEW_MODES } from './preview-pieces'
import { projectProblem } from './project-problem'
import { SPLIT_KINDS } from './split-kinds'
import { projectFrames } from './timeline-math'
import { TitleListsSchema } from './title-lists'
import { type EditorProject, EditorProjectSchema } from './types'

function refuse(context: RefinementCtx, message: string | null): void {
  if (!isNil(message)) {
    context.addIssue({ code: 'custom', message })
  }
}

/** A project from the page. Stricter than the stored one, so an old file still opens. */
export const SentProjectSchema = EditorProjectSchema.superRefine((project, context) => {
  refuse(context, projectProblem(project))
})

export interface EditorProjectView {
  project: EditorProject
  missingRefs: string[]
}

/** Items somebody is about to delete. */
export const SourceQuerySchema = z.object({
  recordIds: z.array(z.string()).max(10_000).default([]),
  uploadIds: z.array(z.string()).max(10_000).default([]),
})

export type SourceQuery = z.infer<typeof SourceQuerySchema>

export const SourceUsesSchema = z.object({
  projects: z.array(z.string()),

  /** False when a project file could not be read, so the list may lack a name. */
  isComplete: z.boolean(),
})

export type SourceUses = z.infer<typeof SourceUsesSchema>

export interface EditorProjectSummary {
  id: string
  name: string
  updatedAt: string
  clipCount: number
}

/** How a version was made with the Grade tool. The parent is the picture before the grade. */
export interface GradedVersion {
  parentId: string
  grade: Grade
}

/** The version of a History item that a source shows. */
export interface SourceOutput {
  recordKind: RecordKind
  recordId: string

  /** Null while the item has no versions. */
  versionId: string | null

  /** The Grade tool made this version, so its colors are already in the file. */
  isGraded: boolean

  /** Null when the version can not be made again from its parent. */
  graded: GradedVersion | null
}

/** Facts and waveform of one source. Peaks run evenly over the whole length, 0 to 1. */
export interface EditorSourceInfo {
  hasAudio: boolean
  durationSec: number | null
  width: number | null
  height: number | null
  peaks: number[]

  /** History item the file belongs to. Null for a file from somewhere else. */
  output: SourceOutput | null
}

export const EditorExportBodySchema = z.object({
  /** The project as it was when the export started. Later edits must not change the file. */
  project: SentProjectSchema,
  settings: ExportSettingsSchema,
  titles: TitleListsSchema,

  /** Place from a save dialog. Null where no dialog exists, so the file waits for a download. */
  savePath: z.string().trim().min(1).nullable(),
})

export const ExportTargetBodySchema = z.object({
  name: z.string().max(200),
  format: z.enum(EXPORT_FORMATS),
})

export type ExportTargetBody = z.infer<typeof ExportTargetBodySchema>

/** Null when the dialog was cancelled. */
export const ExportTargetReplySchema = z.object({ path: z.string().nullable() })

interface PreviewSpan {
  project: EditorProject
  fromFrame: number
  toFrame: number
}

function spanProblem(span: PreviewSpan): string | null {
  const { project, fromFrame, toFrame } = span
  const frames = toFrame - fromFrame

  if (frames < 1 || frames > pieceFramesMax(project.fps) || toFrame > projectFrames(project)) {
    return 'This part can not be previewed'
  }

  return null
}

export const EditorPreviewBodySchema = z
  .object({
    /** The open project, which may be newer than the saved one. Already in preview size. */
    project: SentProjectSchema,
    mode: z.enum(PREVIEW_MODES),
    fromFrame: z.number().int().min(0),
    toFrame: z.number().int().min(1),
    titles: TitleListsSchema,
  })
  .superRefine((body, context) => {
    refuse(context, spanProblem(body))
  })

export type EditorPreviewBody = z.infer<typeof EditorPreviewBodySchema>

export type EditorExportBody = z.infer<typeof EditorExportBodySchema>

export const SpokenWordSchema = z.object({
  text: z.string(),
  fromSec: z.number(),
  toSec: z.number(),
})

const ProgressSchema = z.object({ type: z.literal('progress'), percent: z.number() })
const ResultSchema = z.object({ type: z.literal('result'), result: z.unknown() })
const ErrorSchema = z.object({ type: z.literal('error'), error: z.string() })

/** One line of the answer of a long job. The last one has the result or the error. */
export const ProgressEventSchema = z.discriminatedUnion('type', [
  ProgressSchema,
  ResultSchema,
  ErrorSchema,
])

export type ProgressEvent = z.infer<typeof ProgressEventSchema>

export const SplitBodySchema = z.object({
  kind: z.enum(SPLIT_KINDS),

  /** Part of the source to split, in source seconds. */
  fromSec: z.number().min(0),
  lengthSec: z.number().gt(0).max(3600),

  /** Name of the source, for the names of the new files. */
  name: z.string().max(300),
})

export type SplitBody = z.infer<typeof SplitBodySchema>

export const SoundPartSchema = z.object({
  label: z.string(),
  sourceRef: z.string(),
  startSec: z.number(),
  durationSec: z.number(),
})

export const EditorExportJobSchema = z.object({
  id: z.string(),
  state: z.enum(['running', 'done', 'failed', 'cancelled']),
  percent: z.number(),

  /** A finished file that could not be saved is done, not saved, and has the error. */
  isSaved: z.boolean(),

  /** Name of the replaced file, when it stays next to the export. */
  keptFile: z.string().nullable(),
  error: z.string().nullable(),
  elapsedMs: z.number(),
})

export type EditorExportJob = z.infer<typeof EditorExportJobSchema>
