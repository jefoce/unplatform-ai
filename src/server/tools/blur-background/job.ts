import 'server-only'

import { isNil } from 'lodash-es'

import { BLUR_PREVIEW_MAX_SIDE_PX, MAX_IMAGE_PIXELS } from '@/core/constants'
import type { DepthMode } from '@/core/models/model-constants'
import { TOOL_CATALOG } from '@/core/tools/tool-catalog'
import type { ToolOutput } from '@/core/tools/tool-output'

import { removeBackgroundImageJob } from '../matting/engine'
import type { BlurDepthConfig, DepthExecutor } from './session'
import type { SubjectReader } from './subject'

export interface BlurToolJobParams {
  sourceFile: string
  strength: number
  focus?: number
  depth: BlurDepthConfig
  depthMode: DepthMode
  executor: DepthExecutor
  subjectReader: SubjectReader | null
  signal?: AbortSignal
}

/**
 * Runs the whole blur tool in the engine child, including the subject mask.
 */
export async function runBlurToolJob(params: BlurToolJobParams): Promise<ToolOutput> {
  const { sourceFile, strength, focus, depth, depthMode, executor, subjectReader, signal } = params
  const runImageJob = executor.runImageJob

  if (isNil(runImageJob)) {
    throw new Error('The blur executor cannot run image jobs')
  }

  let subjectMask: ArrayBuffer | undefined

  if (!isNil(subjectReader)) {
    const matted = await removeBackgroundImageJob({
      source: sourceFile,
      edge: 'soft',
      executor: subjectReader.executor,
      signal,
    })

    subjectMask = Uint8Array.from(matted.mask).buffer
  }

  const reply = await runImageJob({
    sourceFile,
    strength,
    focus,
    depth,
    depthMode,
    subjectMask,
    previewMaxSide: BLUR_PREVIEW_MAX_SIDE_PX,
    maxImagePixels: MAX_IMAGE_PIXELS,
    signal,
  })

  signal?.throwIfAborted()

  return {
    data: Buffer.from(reply.data),
    ext: reply.ext,
    kind: 'image',
    width: reply.width,
    height: reply.height,
    hasAlpha: reply.hasAlpha,
    label: TOOL_CATALOG.blur_background.label,
  }
}
