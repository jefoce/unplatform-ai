import 'server-only'

import { isNil } from 'lodash-es'
import { z } from 'zod'

import { SEGMENT_MODEL_SIDE_PX } from '@/core/constants'

import { engineEntry, type EngineWorker, spawnEngine } from '../onnx/engine-process'
import { createInferClient, type InferClient } from '../onnx/infer-client'
import { modelPool, withModel } from '../onnx/model-pool'

const EmbeddingReplySchema = z.object({
  dims: z.array(z.number().int().positive()).length(4),
  data: z.instanceof(ArrayBuffer),
})

const EncodedReplySchema = z.object({
  type: z.literal('encoded'),
  id: z.number().int(),
  maps: z.array(EmbeddingReplySchema).length(3),
})

const MaskReplySchema = z.object({
  type: z.literal('mask'),
  id: z.number().int(),
  score: z.number(),
  dims: z.array(z.number().int().positive()).length(4),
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

export interface Sam2Embedding {
  dims: number[]
  data: Float32Array
}

export interface Sam2Embeddings {
  maps: Sam2Embedding[]
}

export interface Sam2Mask {
  width: number
  height: number
  score: number
  logits: Float32Array
}

export interface Sam2DecodeParams {
  embeddings: Sam2Embeddings
  points: Sam2Point[]
  box?: Sam2Box
}

export interface Sam2ClientParams {
  encoderPath: string
  decoderPath: string
  spawn?: () => EngineWorker
}

export interface Sam2Client {
  encode(data: Float32Array, signal?: AbortSignal): Promise<Sam2Embeddings>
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
  const width = reply.dims[3] ?? 0
  const height = reply.dims[2] ?? 0
  const logits = new Float32Array(reply.data)

  if (logits.length !== width * height) {
    throw new Error('Segmentation worker returned a mask that does not match its size')
  }

  return { width, height, score: reply.score, logits }
}

function defaultWorker(): EngineWorker {
  return spawnEngine(engineEntry('segment'))
}

export function createSam2Client(params: Sam2ClientParams): Sam2Client {
  const { encoderPath, decoderPath, spawn } = params

  const client: InferClient = createInferClient({
    spawn: spawn ?? defaultWorker,
    tool: 'segment',
    modelPath: encoderPath,
  })

  async function encode(tensor: Float32Array, signal?: AbortSignal): Promise<Sam2Embeddings> {
    const expected = SEGMENT_MODEL_SIDE_PX * SEGMENT_MODEL_SIDE_PX * 3

    if (tensor.length !== expected) {
      throw new Error('Segmentation encoder needs a 1024 px three channel tensor')
    }

    const data = exactBuffer(tensor)

    const reply = await client.request({
      message: {
        type: 'encode',
        encoderPath,
        decoderPath,
        data,
      },
      transfer: [data],
      signal,
    })

    const parsed = EncodedReplySchema.safeParse(reply)

    if (!parsed.success) {
      throw new Error('Segmentation worker returned the wrong reply for encode')
    }

    return {
      maps: parsed.data.maps.map((map) => {
        return { dims: map.dims, data: new Float32Array(map.data) }
      }),
    }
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
    createClient: (workerSpawn) => {
      return createSam2Client({
        encoderPath: paths.encoderPath,
        decoderPath: paths.decoderPath,
        spawn: workerSpawn,
      })
    },
  })

  return {
    encode: (data, signal) => {
      return withModel(modelId, (client: Sam2Client) => {
        return client.encode(data, signal)
      })
    },
    decode: (params, signal) => {
      return withModel(modelId, (client: Sam2Client) => {
        return client.decode(params, signal)
      })
    },
  }
}
