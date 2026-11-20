import 'server-only'

import { createHash } from 'node:crypto'
import fs from 'node:fs/promises'

import { isNil } from 'lodash-es'

import type { ToolSegmentResult } from '@/core/api/tools'
import { SEGMENT_MODEL_SIDE_PX } from '@/core/constants'
import { type BuiltinModel, type ModelFile, modelFileName } from '@/core/models/model-schema'
import type { ToolBox, ToolPoint } from '@/core/tools/tool-inputs'
import { TOOL_MODEL_MISSING_ERROR } from '@/core/tools/tool-types'

import { HttpError } from '../../errors'
import sharp, { SHARP_INPUT_OPTIONS, sharpQueue } from '../../media/sharp'
import { listBuiltinModels } from '../../models/manifest'
import { isModelInstalled, modelFilePath } from '../../models/store'
import { registerToolSegmenter, type ToolSegmentParams } from '../segmenter'
import { resolveSource } from '../source'
import { segmentEmbeddings } from './embeddings'
import { isSegmentMockMode, mockSegmentImage } from './mock'
import {
  getSam2Client,
  type Sam2Box,
  type Sam2ClientParams,
  type Sam2Embeddings,
  type Sam2Point,
} from './sam2'

const CHANNEL_MEAN = [0.485, 0.456, 0.406] as const
const CHANNEL_STD = [0.229, 0.224, 0.225] as const
const PNG_DATA_URL = 'data:image/png;base64,'

interface DecodedImage {
  hash: string
  width: number
  height: number
  data: Buffer
}

interface ModelFrame {
  width: number
  height: number
  scaleX: number
  scaleY: number
}

interface MaskBytesParams {
  logits: Float32Array
  cropWidth: number
  cropHeight: number
  width: number
  height: number
}

interface MaskEncodeParams {
  bytes: Uint8Array
  width: number
  height: number
}

interface EncodeEmbeddingsParams {
  image: DecodedImage
  frame: ModelFrame
  paths: Sam2ClientParams
}

function clampInt(value: number, max: number): number {
  return Math.max(0, Math.min(max, value))
}

async function loadImage(file: string): Promise<DecodedImage> {
  const bytes = await fs.readFile(file)
  const hash = createHash('sha256').update(bytes).digest('hex')

  const decoded = await sharpQueue.run(async () => {
    return sharp(bytes, SHARP_INPUT_OPTIONS)
      .rotate()
      .toColourspace('srgb')
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })
  })

  return {
    hash,
    width: decoded.info.width,
    height: decoded.info.height,
    data: decoded.data,
  }
}

function modelFrame(image: DecodedImage): ModelFrame {
  const scale = SEGMENT_MODEL_SIDE_PX / Math.max(image.width, image.height)
  const width = Math.max(1, Math.round(image.width * scale))
  const height = Math.max(1, Math.round(image.height * scale))

  return {
    width,
    height,
    scaleX: width / image.width,
    scaleY: height / image.height,
  }
}

async function prepareImage(image: DecodedImage, frame: ModelFrame): Promise<Float32Array> {
  const resized = await sharpQueue.run(async () => {
    return sharp(image.data, {
      raw: { width: image.width, height: image.height, channels: 3 },
    })
      .resize(frame.width, frame.height, { fit: 'fill', kernel: 'linear' })
      .raw()
      .toBuffer()
  })

  const plane = SEGMENT_MODEL_SIDE_PX * SEGMENT_MODEL_SIDE_PX
  const data = new Float32Array(plane * 3)

  for (let y = 0; y < frame.height; y += 1) {
    for (let x = 0; x < frame.width; x += 1) {
      const source = (y * frame.width + x) * 3
      const target = y * SEGMENT_MODEL_SIDE_PX + x

      data[target] = ((resized[source] ?? 0) / 255 - CHANNEL_MEAN[0]) / CHANNEL_STD[0]
      data[plane + target] = ((resized[source + 1] ?? 0) / 255 - CHANNEL_MEAN[1]) / CHANNEL_STD[1]

      data[plane * 2 + target] =
        ((resized[source + 2] ?? 0) / 255 - CHANNEL_MEAN[2]) / CHANNEL_STD[2]
    }
  }

  return data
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

function thresholdMask(params: MaskBytesParams): Uint8Array {
  const { logits, cropWidth, cropHeight, width, height } = params
  const bytes = new Uint8Array(width * height)
  const stride = Math.ceil(cropWidth)
  const scaleX = cropWidth / width
  const scaleY = cropHeight / height

  for (let y = 0; y < height; y += 1) {
    const sampleY = (y + 0.5) * scaleY - 0.5
    const y0 = clampInt(Math.floor(sampleY), Math.ceil(cropHeight) - 1)
    const y1 = clampInt(y0 + 1, Math.ceil(cropHeight) - 1)
    const dy = Math.max(0, Math.min(1, sampleY - y0))

    for (let x = 0; x < width; x += 1) {
      const sampleX = (x + 0.5) * scaleX - 0.5
      const x0 = clampInt(Math.floor(sampleX), stride - 1)
      const x1 = clampInt(x0 + 1, stride - 1)
      const dx = Math.max(0, Math.min(1, sampleX - x0))

      const top = (logits[y0 * stride + x0] ?? 0) * (1 - dx) + (logits[y0 * stride + x1] ?? 0) * dx

      const bottom =
        (logits[y1 * stride + x0] ?? 0) * (1 - dx) + (logits[y1 * stride + x1] ?? 0) * dx

      const value = top * (1 - dy) + bottom * dy

      if (value > 0) {
        bytes[y * width + x] = 255
      }
    }
  }

  return bytes
}

async function encodeMask(params: MaskEncodeParams): Promise<Buffer> {
  const { bytes, width, height } = params

  return sharpQueue.run(async () => {
    return sharp(Buffer.from(bytes), { raw: { width, height, channels: 1 } })
      .toColourspace('b-w')
      .png()
      .toBuffer()
  })
}

function findModelFile(model: BuiltinModel, prefix: string): ModelFile {
  const file = model.files.find((item) => {
    const name = modelFileName(item.path)

    return name.startsWith(prefix) && name.endsWith('.onnx')
  })

  if (isNil(file)) {
    throw new Error(`Segment model ${model.id} has no ${prefix} file`)
  }

  return file
}

async function modelPaths(): Promise<Sam2ClientParams> {
  const model = listBuiltinModels().find((item) => {
    return item.toolRole === 'segment'
  })

  if (isNil(model)) {
    throw new Error('No segment model in the builtin manifest')
  }

  if (!(await isModelInstalled(model))) {
    throw new HttpError(409, TOOL_MODEL_MISSING_ERROR)
  }

  return {
    encoderPath: modelFilePath({ model, file: findModelFile(model, 'vision_encoder') }),
    decoderPath: modelFilePath({
      model,
      file: findModelFile(model, 'prompt_encoder_mask_decoder'),
    }),
  }
}

async function encodeEmbeddings(params: EncodeEmbeddingsParams): Promise<Sam2Embeddings> {
  const { image, frame, paths } = params
  const cached = segmentEmbeddings.get(image.hash)

  if (!isNil(cached)) {
    return cached
  }

  const data = await prepareImage(image, frame)

  const embeddings = await getSam2Client(paths).encode(data)

  segmentEmbeddings.set(image.hash, embeddings)

  return embeddings
}

/**
 * Cuts the clicked object out of one saved image.
 * The decoder runs per prompt with embeddings cached by file hash.
 */
export async function segmentImage(params: ToolSegmentParams): Promise<ToolSegmentResult> {
  const { source, inputs, signal } = params

  signal.throwIfAborted()

  const resolved = await resolveSource(source, 'Click segmentation')

  signal.throwIfAborted()

  const paths = await modelPaths()
  const image = await loadImage(resolved.file)

  signal.throwIfAborted()

  const frame = modelFrame(image)
  const embeddings = await encodeEmbeddings({ image, frame, paths })

  signal.throwIfAborted()

  const mask = await getSam2Client(paths).decode({
    embeddings,
    points: mapPoints(inputs.points, frame),
    box: mapBox(inputs.box, frame),
  })

  signal.throwIfAborted()

  // The mask covers the padded model square, so sample only its content corner.
  const scaleX = mask.width / SEGMENT_MODEL_SIDE_PX
  const scaleY = mask.height / SEGMENT_MODEL_SIDE_PX

  const bytes = thresholdMask({
    logits: mask.logits,
    cropWidth: Math.max(1, Math.round(frame.width * scaleX)),
    cropHeight: Math.max(1, Math.round(frame.height * scaleY)),
    width: image.width,
    height: image.height,
  })

  const png = await encodeMask({ bytes, width: image.width, height: image.height })

  return { mask: `${PNG_DATA_URL}${png.toString('base64')}`, score: mask.score }
}

export function registerSegmentTool(): void {
  if (isSegmentMockMode()) {
    registerToolSegmenter(mockSegmentImage)

    return
  }

  registerToolSegmenter(segmentImage)
}
