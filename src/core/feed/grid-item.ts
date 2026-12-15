import type { JobStatus } from '../schemas/generation-record'
import type { ImageRecordStatus } from '../schemas/image-record'
import type { ToolSettingChip } from '../tools/tool-settings'
import type { ToolEngine } from '../tools/tool-types'

export const RECORD_KINDS = ['video', 'image'] as const
export type RecordKind = (typeof RECORD_KINDS)[number]

export type GridItemStatus = JobStatus | ImageRecordStatus

/**
 * Mask run that writes into the card it sits on, never a card of its own.
 */
export interface MaskRunBadge {
  id: string
  isFailed: boolean
  estimatedUsd: number | null
  graceNotBefore?: string | null
}

/**
 * Tool settings a card renders in place of the generation prompt.
 */
export interface ToolItemView {
  label: string
  engine: ToolEngine
  engineLine: string
  endpointId: string | null
  sourceThumbSrc: string
  sourceLabel: string
  settings: ToolSettingChip[]
  createdAt: string
}

/**
 * One tile. Images produce one item per output, video one per record.
 * `id` is the output id for images, the record id for video.
 */
export interface GridItem {
  id: string
  recordId: string

  recordKind: RecordKind
  status: GridItemStatus
  createdAt: string
  favorite: boolean
  width: number | null
  height: number | null
  thumbSrc: string
  mediaSrc: string

  /**
   * Media ref behind the tile, empty when the item has no media yet.
   */
  previewRef: string

  /**
   * Media ref of the version the card shows. Null when there are no edits.
   */
  cover: string | null
  versionCount: number
  hasAlpha: boolean
  modelTitle: string
  prompt: string
  costUsd: number | null
  canSelect: boolean

  /**
   * Id of the tool run this placeholder stands in for, absent on real records.
   */
  toolRunId?: string

  /**
   * Running or failed mask edit that writes into this card's record.
   */
  maskRun?: MaskRunBadge

  /**
   * Tool view model, set on a tool run and on its finished record.
   */
  tool?: ToolItemView
}
