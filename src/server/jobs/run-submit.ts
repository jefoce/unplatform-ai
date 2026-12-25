import 'server-only'

import { isEmpty, isNil } from 'lodash-es'

import type { UploadsById } from '@/core/api/uploads'
import { MAX_REQUEST_MB } from '@/core/constants'
import { isNonEmptyString } from '@/core/guards'
import { INTERRUPT_SENDING_TEXT } from '@/core/provider-errors/app'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import { graceDelayMs, inputIds, transportsFor, withTransports } from '@/core/submit-state'
import type { ResolvedTransport } from '@/core/transport'
import type { Dict } from '@/core/utility-types'
import { missingInputText } from '@/core/validation/references'
import { editClipOf } from '@/core/video-edit/edit-input'

import { findVideoPresetAny } from '../catalog/model-catalog'
import { convertEditClip, type EditClipCopy, removeEditClip } from '../media/edit-clip'
import { missingPresetError } from '../providers/custom/record-instance'
import { ProviderError, providerStatusOf } from '../providers/provider-error'
import type { SubmittedJob } from '../providers/types'
import { getGeneration, saveGeneration } from '../repos/generations'
import { secretsReady } from '../secrets'
import { getObjectStore } from '../storage/registry'
import { withLock } from '../sync/lock'
import { loadUploads } from '../uploads/uploads'
import { emitJobSent } from './job-events'
import { buildMedia, recordSent, send, uploadUrls } from './submit-media'
import { setSubmitStage } from './submit-queue'
import type { SubmitOutcome } from './submit-queue-factory'
import { throwIfStopped, updateSubmit } from './submit-record'

const LIMIT_BYTES = MAX_REQUEST_MB * 1024 * 1024

interface Prepared {
  record: GenerationRecord
  uploads: UploadsById
  transports: Dict<ResolvedTransport>
}

/** Uploads url inputs, then submits once. Failures are stored. */
export async function runSubmit(id: string, signal?: AbortSignal): Promise<SubmitOutcome> {
  await secretsReady()
  const record = await getGeneration(id)

  if (record?.status !== 'submitting') {
    return 'done'
  }

  if (record.submit?.stage === 'grace' && graceDelayMs(record.submit.notBefore) > 0) {
    return 'requeue'
  }

  try {
    const prepared = await beginUpload(id)

    if (!prepared) {
      return 'done'
    }

    setSubmitStage(id, 'uploading')

    await uploadAndSend(prepared, signal)
  } catch (error) {
    await fail(id, error)
  } finally {
    setSubmitStage(id, null)
  }

  return 'done'
}

async function beginUpload(id: string): Promise<Prepared | null> {
  return withLock(id, async () => {
    const record = await getGeneration(id)

    if (record?.status !== 'submitting' || record.submit?.stage !== 'grace') {
      return null
    }

    const preset = await findVideoPresetAny(record.input.presetId)

    if (!preset) {
      throw missingPresetError(record)
    }

    const uploads = await loadUploads(record.input)

    const transports = transportsFor({
      uploads,
      preset,
      remoteConfigured: !isNil(getObjectStore()),
      editSourceId: record.input.editSource,
    })

    const hasUploads = !isEmpty(inputIds(record.input))
    let saved = record

    if (hasUploads) {
      saved = await saveGeneration({
        ...record,
        inputsSnapshot: withTransports(record.inputsSnapshot, transports),
        submit: { stage: 'uploading', progress: 0 },
      })
    }

    return { record: saved, uploads, transports }
  })
}

async function uploadAndSend(params: Prepared, signal?: AbortSignal): Promise<void> {
  const copy = await editCopyOf(params, signal)

  try {
    await uploadThenSend({ ...params, copy }, signal)
  } finally {
    await removeEditClip(copy)
  }
}

/**
 * Converted copy of the clip an edit changes, or null when it can go as it is.
 */
async function editCopyOf(params: Prepared, signal?: AbortSignal): Promise<EditClipCopy | null> {
  const { record, uploads } = params
  const clip = editClipOf(record.input, uploads)
  const preset = await findVideoPresetAny(record.input.presetId)

  if (isNil(clip) || clip.missing === true || isNil(preset?.edit)) {
    return null
  }

  return convertEditClip({ upload: clip, edit: preset.edit, signal })
}

function copiesOf(record: GenerationRecord, copy: EditClipCopy | null): Dict<EditClipCopy> {
  const { editSource } = record.input

  if (isNil(copy) || isNil(editSource)) {
    return {}
  }

  return { [editSource]: copy }
}

interface UploadThenSendParams extends Prepared {
  copy: EditClipCopy | null
}

async function uploadThenSend(params: UploadThenSendParams, signal?: AbortSignal): Promise<void> {
  const { record, uploads, transports, copy } = params

  throwIfStopped(signal)

  const missingText = missingInputText({ input: record.input, uploads })

  if (!isNil(missingText)) {
    throw new Error(missingText)
  }

  const preset = await findVideoPresetAny(record.input.presetId)

  if (!preset) {
    throw missingPresetError(record)
  }

  await uploadUrls({
    id: record.id,
    uploads,
    transports,
    copies: copiesOf(record, copy),
    signal,
  })

  throwIfStopped(signal)

  const built = await buildMedia({
    uploads,
    transports,
    preset,
    endpointId: endpointIdOf(record),
    signal,
  })

  await recordSent(record.id, built.plan)

  if (built.encodedBytes > LIMIT_BYTES) {
    const mb = Math.ceil(built.encodedBytes / (1024 * 1024))

    throw new Error(`Inputs too large in total (${mb} MB, max ${MAX_REQUEST_MB} MB)`)
  }

  throwIfStopped(signal)
  // Mark the stage before the save so shutdown waits for the send that follows it.
  setSubmitStage(record.id, 'sending')
  const restoreStage = record.submit?.stage === 'uploading' ? 'uploading' : null
  let marked: GenerationRecord | null

  try {
    marked = await markSending(record.id)
  } catch (error) {
    setSubmitStage(record.id, restoreStage)

    throw error
  }

  if (!marked) {
    setSubmitStage(record.id, restoreStage)

    return
  }

  const response = await send({ record, preset, uploads, transports, built, signal })
  const saved = await complete(record.id, response)

  if (saved) {
    emitJobSent(record.id)
  }
}

/** Custom records carry the endpoint id in their source snapshot. */
function endpointIdOf(record: GenerationRecord): string | null {
  if (isNil(record.source)) {
    return null
  }

  return record.source.instanceId
}

/** Records the send, accepting a record that skipped the upload stage. */
async function markSending(id: string): Promise<GenerationRecord | null> {
  return updateSubmit(id, (current) => {
    const stage = current.submit?.stage

    if (stage !== 'uploading' && stage !== 'grace') {
      return null
    }

    return { ...current, submit: { ...current.submit, stage: 'sending' } }
  })
}

async function complete(id: string, response: SubmittedJob): Promise<GenerationRecord | null> {
  return updateSubmit(id, (record) => {
    if (record.status !== 'submitting') {
      return null
    }

    return {
      ...record,
      status: response.status,
      job: { id: response.jobId, submittedAt: new Date().toISOString() },
      submit: undefined,
    }
  })
}

async function fail(id: string, error: unknown): Promise<void> {
  await updateSubmit(id, (record) => {
    if (record.status !== 'submitting' || isNonEmptyString(record.job?.id)) {
      return null
    }

    return {
      ...record,
      status: 'failed',
      error: failText(record, error),
      errorStatus: providerStatusOf(error),
      submit: undefined,
    }
  })
}

/** A send that may have reached the provider keeps the job-may-exist warning. */
function failText(record: GenerationRecord, error: unknown): string {
  const isUncertain =
    error instanceof TypeError ||
    (error instanceof ProviderError &&
      (error.kind === 'timeout' || error.kind === 'charged_unknown'))

  if (record.submit?.stage === 'sending' && isUncertain) {
    return INTERRUPT_SENDING_TEXT
  }

  return submitError(error)
}

/**
 * The provider chose its display text when it built the error.
 */
export function submitError(error: unknown): string {
  if (error instanceof ProviderError) {
    return error.displayText
  }

  if (error instanceof Error) {
    return error.message
  }

  return 'Submit failed'
}
