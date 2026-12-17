import 'server-only'

import { isEmpty, isNil } from 'lodash-es'

import type { ToolRecord } from '@/core/schemas/tool-record'
import { isVideoToolRole, type ToolRole } from '@/core/tools/tool-types'

import type { UpaiReference, UpaiToolBody } from '../providers/custom/body'
import { IMAGE_JOBS_PATH, imageJobPath } from '../providers/custom/image'
import { VIDEO_JOBS_PATH, videoJobPath } from '../providers/custom/video'
import type { MaskWire } from '../tools/mask/upload'

export interface ToolJobPaths {
  submit: string
  read: (jobId: string) => string
  cancel: (jobId: string) => string
}

function imageJobPaths(): ToolJobPaths {
  return {
    submit: IMAGE_JOBS_PATH,
    read: (jobId) => {
      return imageJobPath(jobId)
    },
    cancel: (jobId) => {
      return imageJobPath(jobId, '/cancel')
    },
  }
}

function videoJobPaths(): ToolJobPaths {
  return {
    submit: VIDEO_JOBS_PATH,
    read: (jobId) => {
      return videoJobPath(jobId)
    },
    cancel: (jobId) => {
      return videoJobPath(jobId, '/cancel')
    },
  }
}

export function toolJobPaths(role: ToolRole): ToolJobPaths {
  if (isVideoToolRole(role)) {
    return videoJobPaths()
  }

  return imageJobPaths()
}

interface ToolBodyParams {
  record: ToolRecord
  modelId: string
  source: UpaiReference
  masks: MaskWire[] | undefined
}

function toolPrompt(record: ToolRecord): string {
  if ('prompt' in record.inputs) {
    return record.inputs.prompt
  }

  return ''
}

export function toolBody(params: ToolBodyParams): UpaiToolBody {
  const { record, modelId, source, masks } = params

  const body: UpaiToolBody = {
    model: modelId,
    prompt: toolPrompt(record),
    input_references: [source],
  }

  if (!isNil(masks) && !isEmpty(masks)) {
    body.masks = masks
  }

  if (!isNil(record.toolOptions) && !isEmpty(record.toolOptions)) {
    body.tool_options = record.toolOptions
  }

  return body
}
