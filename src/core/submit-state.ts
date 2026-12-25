import { isNil } from 'lodash-es'

import type { UploadsById } from './api/uploads'
import { GRACE_STALE_MS } from './constants'
import { MLX_ENDPOINT_ID } from './endpoints'
import { isNonEmptyString, isOneOf } from './guards'
import { primaryBinding } from './presets/common/bindings'
import { endpointIdFromPresetId } from './presets/custom'
import { editClipTransport } from './presets/video/edit'
import type { VideoPreset } from './presets/video/types'
import type { ProviderKindId } from './providers/types'
import {
  type GenerationInput,
  type GenerationRecord,
  type InputSnapshot,
  JOB_STATUSES,
  type JobStatus,
  type RecordSubmit,
} from './schemas/generation-record'
import { type ImageRecordStatus, isImageActiveStatus } from './schemas/image-record'
import { type ResolvedTransport, resolveTransport } from './transport'
import type { Dict } from './utility-types'

function parseNotBefore(notBefore: string | undefined): number {
  if (!isNonEmptyString(notBefore)) {
    return Number.NaN
  }

  return Date.parse(notBefore)
}

/** Remaining grace delay in ms. A missing, invalid or past notBefore is 0. */
export function graceDelayMs(notBefore: string | undefined, now = Date.now()): number {
  const at = parseNotBefore(notBefore)

  if (!Number.isFinite(at)) {
    return 0
  }

  return Math.max(0, at - now)
}

/** True when a grace record waited longer than GRACE_STALE_MS past notBefore. */
interface StaleGraceRecord {
  status: string
  submit?: RecordSubmit
}

export function isStaleGrace(record: StaleGraceRecord, now = Date.now()): boolean {
  if (record.status !== 'submitting' || record.submit?.stage !== 'grace') {
    return false
  }

  const at = parseNotBefore(record.submit.notBefore)

  return Number.isFinite(at) && now - at > GRACE_STALE_MS
}

/**
 * Cancel is allowed only before anything was uploaded or sent.
 */
export function canCancelInGrace(
  record: Pick<GenerationRecord, 'status' | 'submit' | 'job'>,
): boolean {
  return (
    record.status === 'submitting' &&
    !isNonEmptyString(record.job?.id) &&
    record.submit?.stage === 'grace'
  )
}

export const RUN_CANCEL_KINDS = ['video', 'image', 'mask', 'tool'] as const
export type RunCancelKind = (typeof RUN_CANCEL_KINDS)[number]

/** True for a model of the MLX engine, which runs inside the app. */
export function isLocalPreset(presetId: string): boolean {
  return endpointIdFromPresetId(presetId) === MLX_ENDPOINT_ID
}

interface LocalImageRun {
  status: ImageRecordStatus
  input: LocalImageInput
}

interface LocalImageInput {
  presetId: string
}

/**
 * A run on this Mac can stop at any time. Nothing was sent or charged,
 * and it holds the GPU and the memory until it ends.
 */
export function canStopLocalImage(record: LocalImageRun): boolean {
  return isImageActiveStatus(record.status) && isLocalPreset(record.input.presetId)
}

interface CanCancelRunParams {
  kind: RunCancelKind
  provider: ProviderKindId
  graceMs: number
}

/**
 * True when a run may still be cancelled.
 * Local tools always cancel. A custom video job aborts on its own, so it keeps
 * cancel after grace. Image and mask edits cancel only while grace remains.
 */
export function canCancelRun(params: CanCancelRunParams): boolean {
  const { kind, provider, graceMs } = params

  if (kind === 'tool' || (kind === 'video' && provider === 'custom')) {
    return true
  }

  return graceMs > 0
}

/**
 * Every upload id referenced by a normalized input, in order, deduplicated.
 */
export function inputIds(input: GenerationInput): string[] {
  const { frames } = input
  const ids = [input.editSource, frames.start, frames.end, frames.audio, ...input.references]

  return [
    ...new Set(
      ids.filter((id): id is string => {
        return !isNil(id)
      }),
    ),
  ]
}

interface TransportsForParams {
  uploads: UploadsById
  preset: VideoPreset
  remoteConfigured: boolean

  /**
   * Upload an edit changes. It follows the edit rules, not the reference rules.
   */
  editSourceId?: string | null
}

export function transportsFor(params: TransportsForParams): Dict<ResolvedTransport> {
  const { uploads, preset, remoteConfigured: isRemoteConfigured, editSourceId } = params

  return Object.fromEntries(
    Object.values(uploads).map((upload) => {
      if (upload.id === editSourceId && !isNil(preset.edit)) {
        return [upload.id, editClipTransport(preset.edit, isRemoteConfigured)]
      }

      return [
        upload.id,
        resolveTransport({
          binding: primaryBinding(preset),
          kind: upload.kind,
          remoteConfigured: isRemoteConfigured,
        }),
      ]
    }),
  )
}

export function withTransports(
  snapshot: InputSnapshot,
  transports: Dict<ResolvedTransport>,
): InputSnapshot {
  return Object.fromEntries(
    Object.entries(snapshot).map(([id, item]) => {
      const transport = transports[id]

      if (isNil(transport)) {
        return [id, item] as const
      }

      return [id, { ...item, transport }] as const
    }),
  )
}

export function base64Only(transports: Dict<ResolvedTransport>): Dict<ResolvedTransport> {
  return Object.fromEntries(
    Object.keys(transports).map((id) => {
      return [id, 'base64'] as const
    }),
  )
}

export function asJobStatus(value: string): JobStatus | null {
  if (isOneOf(JOB_STATUSES, value)) {
    return value
  }

  return null
}
