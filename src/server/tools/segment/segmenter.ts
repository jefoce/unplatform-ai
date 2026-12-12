import 'server-only'

import { createHash } from 'node:crypto'
import fs from 'node:fs/promises'

import { isNil } from 'lodash-es'

import type { ToolSegmentResult } from '@/core/api/tools'
import { SEGMENT_MODEL_SIDE_PX } from '@/core/constants'
import { DEFAULT_MODEL_ID_BY_ROLE } from '@/core/models/model-types'
import { ModelMissingError } from '@/core/tools/tool-errors'
import type { ToolBox, ToolPoint } from '@/core/tools/tool-inputs'

import { findBuiltinModelForRole } from '../../models/manifest'
import { findModelFilePath, isModelInstalled } from '../../models/store'
import { registerToolSegmenter, type ToolSegmentParams } from '../segmenter'
import { resolveSource } from '../source'
import { type Sam2Encoded, segmentEmbeddings } from './embeddings'
import { isSegmentMockMode, mockSegmentImage } from './mock'
import { getSam2Client, type Sam2Box, type Sam2ClientParams, type Sam2Point } from './sam2'

const PNG_DATA_URL = 'data:image/png;base64,'
const EMBEDDING_CACHE_VERSION = 'sam2-fill-v2'

interface ModelFrame {
  width: number
  height: number
  scaleX: number
  scaleY: number
}

interface EncodeEmbeddingsParams {
  file: string
  hash: string
  paths: Sam2ClientParams
  signal: AbortSignal
}

async function hashFile(file: string): Promise<string> {
  const bytes = await fs.readFile(file)

  return createHash('sha256').update(bytes).digest('hex')
}

function modelFrame(width: number, height: number): ModelFrame {
  // SAM2Transforms stretches the frame to (resolution, resolution), no letterbox.
  return {
    width: SEGMENT_MODEL_SIDE_PX,
    height: SEGMENT_MODEL_SIDE_PX,
    scaleX: SEGMENT_MODEL_SIDE_PX / width,
    scaleY: SEGMENT_MODEL_SIDE_PX / height,
  }
}

function mapPoints(points: ToolPoint[], frame: ModelFrame): Sam2Point[] {
  return points.map((point) => {
    return { x: point.x * frame.scaleX, y: point.y * frame.scaleY, label: point.label }
  })
}

function mapBox(box: ToolBox | undefined, frame: ModelFrame): Sam2Box | undefined {
  if (isNil(box)) {
    return undefined
  }

  return {
    x1: box.x1 * frame.scaleX,
    y1: box.y1 * frame.scaleY,
    x2: box.x2 * frame.scaleX,
    y2: box.y2 * frame.scaleY,
  }
}

async function modelPaths(modelId: string | undefined): Promise<Sam2ClientParams> {
  const requestedId = modelId ?? DEFAULT_MODEL_ID_BY_ROLE.segment
  const model = findBuiltinModelForRole({ role: 'segment', modelId })

  if (isNil(model)) {
    throw new ModelMissingError([requestedId])
  }

  if (!(await isModelInstalled(model))) {
    throw new ModelMissingError([model.id])
  }

  return {
    encoderPath: await findModelFilePath({
      model,
      prefix: 'vision_encoder',
      suffix: '.onnx',
    }),
    decoderPath: await findModelFilePath({
      model,
      prefix: 'prompt_encoder_mask_decoder',
      suffix: '.onnx',
    }),
  }
}

async function encodeEmbeddings(params: EncodeEmbeddingsParams): Promise<Sam2Encoded> {
  const { file, hash, paths, signal } = params
  // Model path keeps two segment models from sharing one image's embeddings.
  const key = `${EMBEDDING_CACHE_VERSION}:${paths.encoderPath}:${hash}`
  const cached = segmentEmbeddings.get(key)

  if (!isNil(cached)) {
    return cached
  }

  const encoded = await getSam2Client(paths).encode(file, signal)

  segmentEmbeddings.set(key, encoded)

  return encoded
}

/**
 * Cuts the clicked object out of one saved image.
 * The child decodes, resizes and encodes, so the main process only sends the file.
 */
export async function segmentImage(params: ToolSegmentParams): Promise<ToolSegmentResult> {
  const { source, inputs, signal } = params

  signal.throwIfAborted()

  const resolved = await resolveSource(source, 'Click segmentation')

  signal.throwIfAborted()

  const paths = await modelPaths(inputs.modelId)
  const hash = await hashFile(resolved.file)

  signal.throwIfAborted()

  const encoded = await encodeEmbeddings({ file: resolved.file, hash, paths, signal })
  const frame = modelFrame(encoded.width, encoded.height)

  signal.throwIfAborted()

  const mask = await getSam2Client(paths).decode(
    {
      embeddings: encoded.embeddings,
      points: mapPoints(inputs.points, frame),
      box: mapBox(inputs.box, frame),
      width: encoded.width,
      height: encoded.height,
    },
    signal,
  )

  signal.throwIfAborted()

  return {
    mask: `${PNG_DATA_URL}${Buffer.from(mask.png).toString('base64')}`,
    score: mask.score,
  }
}

export function registerSegmentTool(): void {
  if (isSegmentMockMode()) {
    registerToolSegmenter(mockSegmentImage)

    return
  }

  registerToolSegmenter(segmentImage)
}
