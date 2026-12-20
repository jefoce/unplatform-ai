'use client'

import { isNil } from 'lodash-es'

import { isNonEmptyString } from '@/core/guards'
import { recordFriendlyError } from '@/core/provider-errors'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import type { ImageRecord } from '@/core/schemas/image-record'
import {
  recordModelSubmitFailure,
  recordModelSubmitSuccess,
} from '@/features/generator/model/provider-failing-store'

interface ImageFailure {
  raw: string
  httpCode?: number
}

interface TrackedProviderRecord {
  provider: string
  tool?: unknown
  origin?: unknown
}

function trackedProvider(record: TrackedProviderRecord): boolean {
  return record.provider === 'openrouter' && isNil(record.tool) && isNil(record.origin)
}

function imageFailure(record: ImageRecord): ImageFailure | null {
  for (const output of record.outputs) {
    if (output.status === 'failed' && isNonEmptyString(output.error)) {
      return { raw: output.error, httpCode: output.errorStatus }
    }
  }

  if (isNonEmptyString(record.error)) {
    return { raw: record.error, httpCode: record.errorStatus }
  }

  return null
}

/**
 * Feeds a finished video run into the client-side provider-failing store.
 */
export function recordVideoOutcome(record: GenerationRecord): void {
  if (!trackedProvider(record)) {
    return
  }

  const modelId = record.input.presetId

  if (record.status === 'completed') {
    recordModelSubmitSuccess(modelId)

    return
  }

  if (record.status !== 'failed' || !isNonEmptyString(record.error)) {
    return
  }

  const friendly = recordFriendlyError({
    kind: 'video',
    presetId: modelId,
    provider: record.provider,
    raw: record.error,
    httpCode: record.errorStatus,
  })

  recordModelSubmitFailure({ modelId, kind: friendly.kind, reason: friendly.title })
}

/**
 * Feeds a finished image run into the client-side provider-failing store.
 */
export function recordImageOutcome(record: ImageRecord): void {
  if (!trackedProvider(record) || !isNil(record.attachedTo)) {
    return
  }

  const modelId = record.input.presetId

  if (record.status === 'completed') {
    recordModelSubmitSuccess(modelId)

    return
  }

  if (record.status !== 'failed') {
    return
  }

  const failure = imageFailure(record)

  if (isNil(failure) || !isNonEmptyString(failure.raw)) {
    return
  }

  const friendly = recordFriendlyError({
    kind: 'image',
    presetId: modelId,
    provider: record.provider,
    raw: failure.raw,
    httpCode: failure.httpCode,
  })

  recordModelSubmitFailure({ modelId, kind: friendly.kind, reason: friendly.title })
}
