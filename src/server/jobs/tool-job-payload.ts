import 'server-only'

import { isEmpty, isNil } from 'lodash-es'

import type { MaskWire } from '@/core/protocol/upai'
import type { ToolRecord } from '@/core/schemas/tool-record'

import type { UpaiReference, UpaiToolBody } from '../providers/custom/body'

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
