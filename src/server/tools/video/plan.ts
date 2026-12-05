import 'server-only'

import { UPSCALE_TILE_PX } from '@/core/constants'
import type { ToolRecord } from '@/core/schemas/tool-record'
import type { UpscaleScale } from '@/core/tools/tiling/tile-plan'
import {
  RemoveBackgroundToolInputSchema,
  type ToolEdgeMode,
  UpscaleToolInputSchema,
} from '@/core/tools/tool-inputs'

import { HttpError } from '../../errors'
import { updateTool } from '../../repos/tools'
import { executorTileSize } from '../upscale/engine'
import { createMattingExecutor, createUpscaleExecutor } from './executors'
import type { FrameMode, ToolPlan } from './pipeline'

export function requireAbort(signal: AbortSignal): void {
  if (signal.aborted) {
    throw new Error('Tool cancelled')
  }
}

export async function setProgress(id: string, progress: number): Promise<void> {
  await updateTool(id, (current) => {
    if (current.status !== 'running') {
      return null
    }

    return { ...current, progress }
  })
}

interface ParsedUpscaleInput {
  scale: UpscaleScale
  modelId: string | null
}

interface ParsedMattingInput {
  edge: ToolEdgeMode
  modelId: string | null
}

function parseUpscaleInput(record: ToolRecord): ParsedUpscaleInput {
  const inputs = UpscaleToolInputSchema.safeParse(record.inputs)

  if (!inputs.success) {
    throw new HttpError(400, 'Invalid video upscale input')
  }

  return { scale: inputs.data.scale, modelId: inputs.data.modelId ?? null }
}

function parseMattingInput(record: ToolRecord): ParsedMattingInput {
  const inputs = RemoveBackgroundToolInputSchema.safeParse(record.inputs)

  if (!inputs.success) {
    throw new HttpError(400, 'Invalid video background removal input')
  }

  return { edge: inputs.data.edge, modelId: inputs.data.modelId ?? null }
}

export function readPlan(record: ToolRecord): ToolPlan {
  if (record.role === 'upscale_video') {
    const input = parseUpscaleInput(record)

    return {
      isUpscale: true,
      isMatting: false,
      scale: input.scale,
      edge: 'soft',
      modelId: input.modelId,
    }
  }

  if (record.role === 'remove_background_video') {
    const input = parseMattingInput(record)

    return {
      isUpscale: false,
      isMatting: true,
      scale: 2,
      edge: input.edge,
      modelId: input.modelId,
    }
  }

  throw new HttpError(400, 'Tool is not a video tool')
}

export async function readMode(plan: ToolPlan, isMock: boolean): Promise<FrameMode> {
  const isMattingMock = isMock && plan.isMatting

  const mode: FrameMode = {
    isMock: isMock && !isMattingMock,
    mattingMock: isMattingMock,
    isUpscale: plan.isUpscale,
    isMatting: plan.isMatting,
    scale: plan.scale,
    edge: plan.edge,
    tilePlan: null,
    tileSize: UPSCALE_TILE_PX,
    upscaleExecutor: null,
    mattingExecutor: null,
  }

  if (isMock) {
    return mode
  }

  if (plan.isUpscale) {
    mode.upscaleExecutor = await createUpscaleExecutor(plan.modelId)
    mode.tileSize = await executorTileSize(mode.upscaleExecutor)
  }

  if (plan.isMatting) {
    mode.mattingExecutor = await createMattingExecutor(plan.modelId)
  }

  return mode
}
