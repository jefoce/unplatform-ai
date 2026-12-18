import 'server-only'

import { isNil, isString } from 'lodash-es'

import { isNonEmptyString, isRecord } from '@/core/guards'
import { maskUploadIds } from '@/core/mask/areas'
import { isImageActive } from '@/core/schemas/image-record'
import { isRecordSource, type ToolRecord } from '@/core/schemas/tool-record'
import { inputIds } from '@/core/submit-state'

import { HttpError } from '../errors'
import { listActiveGenerations } from '../repos/generations'
import { listImages } from '../repos/images'
import { listActiveTools } from '../repos/tools'
import { listUploadRecords } from '../repos/upload-record'

interface LinkedUploadParams {
  recordId: string
  versionId?: string | null
  outputId?: string | null
}

function addString(ids: string[], value: unknown): void {
  if (isNonEmptyString(value)) {
    ids.push(value)
  }
}

function toolUploadIds(record: ToolRecord): string[] {
  const ids: string[] = []

  if (!isRecordSource(record.source)) {
    addString(ids, record.source.uploadId)
  }

  const inputs: unknown = record.inputs

  if (!isRecord(inputs)) {
    return ids
  }

  addString(ids, inputs.maskId)

  if (Array.isArray(inputs.maskIds)) {
    for (const id of inputs.maskIds) {
      if (isString(id)) {
        addString(ids, id)
      }
    }
  }

  return ids
}

async function linkedUploadIds(params: LinkedUploadParams): Promise<Set<string>> {
  const { recordId, versionId, outputId } = params
  const uploads = await listUploadRecords()

  return new Set(
    uploads
      .filter((item) => {
        if (item.source !== 'link' || item.sourceRecordId !== recordId) {
          return false
        }

        if (isNonEmptyString(versionId)) {
          return item.refVersionId === versionId
        }

        if (isNonEmptyString(outputId)) {
          if (isNonEmptyString(item.sourceOutputId)) {
            return item.sourceOutputId === outputId
          }

          return isNil(item.refVersionId)
        }

        return true
      })
      .map((item) => {
        return item.id
      }),
  )
}

function rejectInUse(hasVersion: boolean): never {
  const target = hasVersion ? 'version' : 'record'

  throw new HttpError(
    409,
    `Cannot delete while a job is using a linked reference to this ${target}`,
  )
}

/**
 * Blocks deleting a record or version while an active job reads its linked upload.
 */
export async function assertNoPendingJobUsesRecord(params: LinkedUploadParams): Promise<void> {
  const ids = await linkedUploadIds(params)

  if (ids.size === 0) {
    return
  }

  const hasVersion = isNonEmptyString(params.versionId)

  const hasGenerationJob = (await listActiveGenerations()).some((record) => {
    return inputIds(record.input).some((id) => {
      return ids.has(id)
    })
  })

  if (hasGenerationJob) {
    rejectInUse(hasVersion)
  }

  const hasImageJob = (await listImages()).some((record) => {
    if (!isImageActive(record)) {
      return false
    }

    return maskUploadIds(record.input).some((id) => {
      return ids.has(id)
    })
  })

  if (hasImageJob) {
    rejectInUse(hasVersion)
  }

  const hasToolJob = (await listActiveTools()).some((record) => {
    return toolUploadIds(record).some((id) => {
      return ids.has(id)
    })
  })

  if (hasToolJob) {
    rejectInUse(hasVersion)
  }
}
