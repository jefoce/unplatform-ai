import type { RecordKind } from '@/core/feed/grid-item'
import type { ModelInstallView } from '@/core/models/model-types'
import type { ProgressPhase } from '@/core/progress'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import type { ImageRecord } from '@/core/schemas/image-record'
import type { ToolKind } from '@/core/tools/tool-kind'
import type { Transfer, TransferStop } from '@/features/models/transfers'
import type { TimelineExportJob } from '@/features/shared/timeline-export-job'
import type { ToolRunView } from '@/features/tools/tool-run-types'

export const JOB_CATEGORIES = ['video', 'image', 'tools', 'downloads'] as const

export type JobCategory = (typeof JOB_CATEGORIES)[number]

export const JOB_GROUPS = ['running', 'waiting'] as const

export type JobGroup = (typeof JOB_GROUPS)[number]

export interface HistoryJobTarget {
  kind: 'history'
  itemId: string
  recordId: string
  recordKind: RecordKind
  versionId: string | null
}

export interface ToolJobTarget {
  kind: 'tool'
  itemId: string
  recordId: string
  recordKind: RecordKind
  toolKind: ToolKind
  versionId: string | null
}

type JobTarget = HistoryJobTarget | ToolJobTarget

interface VideoJobCancel {
  kind: 'video'
  recordId: string
  record: GenerationRecord
  mode: 'grace' | 'custom'
}

interface ImageJobCancel {
  kind: 'image'
  recordId: string
}

interface ToolJobCancel {
  kind: 'tool'
  runId: string
}

interface ToolJobDismiss {
  kind: 'tool-dismiss'
  runId: string
}

interface MaskJobDismiss {
  kind: 'mask-dismiss'
  recordId: string
}

interface DownloadJobCancel {
  kind: 'download'
  modelId: string
}

interface TransferJobCancel {
  kind: 'transfer'
  stop: TransferStop
}

export interface TimelineJobCancel {
  kind: 'timeline'
}

export type JobCancel =
  | TimelineJobCancel
  | TransferJobCancel
  | VideoJobCancel
  | ImageJobCancel
  | ToolJobCancel
  | ToolJobDismiss
  | MaskJobDismiss
  | DownloadJobCancel

interface ToolJobRetry {
  kind: 'tool'
  runId: string
}

interface MaskJobRetry {
  kind: 'mask'
  recordId: string
}

/** The file is ready. This opens the save dialog once more. */
interface TimelineJobSave {
  kind: 'timeline-save'
}

export type JobRetry = ToolJobRetry | MaskJobRetry | TimelineJobSave

export type JobLine = JobCategory | 'mlx' | 'mlx-downloads'

export interface JobEntry {
  id: string
  category: JobCategory

  /** Waiting jobs of one line start one after the other. */
  line: JobLine
  group: JobGroup
  title: string
  statusText: string
  thumbSrc: string | null
  progress: number | null
  phase: ProgressPhase
  isActive: boolean
  queuePosition: number | null
  createdAt: string
  finishedAt: string | null
  target: JobTarget | null
  cancel: JobCancel | null
  retry: JobRetry | null
}

/**
 * One finished or running tool run with the record data the job row needs.
 */
export interface ToolJobSource {
  view: ToolRunView
  recordKind: RecordKind
  versionId: string | null
  createdAt: string
  updatedAt: string | null
  hasRecord: boolean
}

export interface JobSources {
  videoRecords: GenerationRecord[]
  imageRecords: ImageRecord[]
  toolRuns: ToolJobSource[]
  downloads: ModelInstallView[]

  /** Every other download, such as MLX models and engine packs. */
  transfers?: readonly Transfer[]

  /** The export of the timeline, while it runs or waits to be saved. */
  timelineExport?: TimelineExportJob | null
}
