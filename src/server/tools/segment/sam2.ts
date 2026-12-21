import 'server-only'

import { isNil } from 'lodash-es'
import { z } from 'zod'

import { MAX_IMAGE_PIXELS } from '@/core/constants'

import { type EngineWorker } from '../onnx/engine-process'
import { engineEntry, spawnEngine } from '../onnx/engine-spawn'
import { createInferClient, type InferClient } from '../onnx/infer-client'
import { modelPool, withModel } from '../onnx/model-pool'
import { type Sam2Embeddings, type Sam2Encoded, segmentEmbeddings } from './embeddings'

const EmbeddingReplySchema = z.object({
  dims: z.array(z.number().int().positive()).length(4),
  data: z.instanceof(ArrayBuffer),
})

const EncodedReplySchema = z.object({
  type: z.literal('encoded'),
  id: z.number().int(),
  maps: z.array(EmbeddingReplySchema).length(3),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
})

const MaskReplySchema = z.object({
  type: z.literal('mask'),
  id: z.number().int(),
  score: z.number(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  data: z.instanceof(ArrayBuffer),
})

export interface Sam2Point {
  x: number
  y: number
  label: 0 | 1
}

export interface Sam2Box {
  x1: number
  y1: number
  x2: number
  y2: number
}

export interface Sam2Mask {
  png: Uint8Array
  width: number
  height: number
  score: number
}

export interface Sam2DecodeParams {
  embeddings: Sam2Embeddings
  points: Sam2Point[]
  box?: Sam2Box
  width: number
  height: number
}

export interface Sam2ClientParams {
  encoderPath: string
  decoderPath: string
  spawn?: () => EngineWorker | Promise<EngineWorker>
}

export interface Sam2Client {
  encode(sourcePath: string, signal?: AbortSignal): Promise<Sam2Encoded>
  decode(params: Sam2DecodeParams, signal?: AbortSignal): Promise<Sam2Mask>
}

function exactBuffer(source: Float32Array | Int32Array): ArrayBuffer {
  const buffer = new ArrayBuffer(source.byteLength)

  new Uint8Array(buffer).set(new Uint8Array(source.buffer, source.byteOffset, source.byteLength))

  return buffer
}

interface PointTensors {
  points: Float32Array
  labels: Int32Array
}

function decodePoints(points: Sam2Point[]): PointTensors {
  const pointData = new Float32Array(points.length * 2)
  const labels = new Int32Array(points.length)

  for (const [index, point] of points.entries()) {
    pointData[index * 2] = point.x
    pointData[index * 2 + 1] = point.y
    labels[index] = point.label
  }

  return { points: pointData, labels }
}

function decodeBox(box: Sam2Box | undefined): Float32Array {
  if (isNil(box)) {
    return new Float32Array(0)
  }

  return Float32Array.from([box.x1, box.y1, box.x2, box.y2])
}

function parseMask(reply: z.infer<typeof MaskReplySchema>): Sam2Mask {
  const png = new Uint8Array(reply.data)

  if (png.byteLength === 0) {
    throw new Error('Segmentation worker returned an empty mask')
  }

  return { png, width: reply.width, height: reply.height, score: reply.score }
}

function defaultWorker(): Promise<EngineWorker> {
  return spawnEngine(engineEntry('segment'))
}

export function createSam2Client(params: Sam2ClientParams): Sam2Client {
  const { encoderPath, decoderPath, spawn } = params

  const client: InferClient = createInferClient({
    spawn: spawn ?? defaultWorker,
    tool: 'segment',
    modelPath: encoderPath,
  })

  async function encode(sourcePath: string, signal?: AbortSignal): Promise<Sam2Encoded> {
    const reply = await client.request({
      message: {
        type: 'encode',
        encoderPath,
        decoderPath,
        sourcePath,
        maxImagePixels: MAX_IMAGE_PIXELS,
      },
      signal,
    })

    const parsed = EncodedReplySchema.safeParse(reply)

    if (!parsed.success) {
      throw new Error('Segmentation worker returned the wrong reply for encode')
    }

    const embeddings = {
      maps: parsed.data.maps.map((map) => {
        return { dims: map.dims, data: new Float32Array(map.data) }
      }),
    }

    return { embeddings, width: parsed.data.width, height: parsed.data.height }
  }

  async function decode(input: Sam2DecodeParams, signal?: AbortSignal): Promise<Sam2Mask> {
    const { embeddings, points } = input
    const pointData = decodePoints(points)
    const pointBuffer = exactBuffer(pointData.points)
    const labelBuffer = exactBuffer(pointData.labels)
    const boxBuffer = exactBuffer(decodeBox(input.box))

    const maps = embeddings.maps.map((map) => {
      return { dims: map.dims, data: exactBuffer(map.data) }
    })

    const reply = await client.request({
      message: {
        type: 'decode',
        encoderPath,
        decoderPath,
        pointCount: points.length,
        points: pointBuffer,
        labels: labelBuffer,
        box: boxBuffer,
        maps,
        width: input.width,
        height: input.height,
      },
      transfer: [
        pointBuffer,
        labelBuffer,
        boxBuffer,
        ...maps.map((map) => {
          return map.data
        }),
      ],
      signal,
    })

    const parsed = MaskReplySchema.safeParse(reply)

    if (!parsed.success) {
      throw new Error('Segmentation worker returned the wrong reply for decode')
    }

    return parseMask(parsed.data)
  }

  return { encode, decode }
}

export function getSam2Client(paths: Sam2ClientParams): Sam2Client {
  const modelId = modelPool.register<Sam2Client>({
    tool: 'segment',
    modelPath: paths.encoderPath,
    spawn: paths.spawn ?? defaultWorker,
    onUnload: () => {
      segmentEmbeddings.clear()
    },
    createClient: (workerSpawn) => {
      return createSam2Client({
        encoderPath: paths.encoderPath,
        decoderPath: paths.decoderPath,
        spawn: workerSpawn,
      })
    },
  })

  return {
    encode: (sourcePath, signal) => {
      return withModel(modelId, (client: Sam2Client) => {
        return client.encode(sourcePath, signal)
      })
    },
    decode: (params, signal) => {
      return withModel(modelId, (client: Sam2Client) => {
        return client.decode(params, signal)
      })
    },
  }
}
