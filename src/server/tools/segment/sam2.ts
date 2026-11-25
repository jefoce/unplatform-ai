import 'server-only'

import { type Transferable, Worker } from 'node:worker_threads'

import { isNil } from 'lodash-es'
import { z } from 'zod'

import { SEGMENT_MODEL_SIDE_PX } from '@/core/constants'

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

const ErrorReplySchema = z.object({
  type: z.literal('error'),
  id: z.number().int(),
  message: z.string(),
})

const ReplySchema = z.discriminatedUnion('type', [
  EncodedReplySchema,
  MaskReplySchema,
  ErrorReplySchema,
])

type SessionReply = z.infer<typeof ReplySchema>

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
  spawn?: () => Worker
}

export interface Sam2Client {
  encode(data: Float32Array): Promise<Sam2Embeddings>
  decode(params: Sam2DecodeParams): Promise<Sam2Mask>
}

interface PendingReply {
  resolve: (reply: SessionReply) => void
  reject: (error: Error) => void
}

interface RequestMessage {
  type: 'encode' | 'decode'
  [key: string]: unknown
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

function parseMask(reply: SessionReply): Sam2Mask {
  if (reply.type !== 'mask') {
    throw new Error('Segmentation worker returned the wrong reply for decode')
  }

  const width = reply.dims[3] ?? 0
  const height = reply.dims[2] ?? 0
  const logits = new Float32Array(reply.data)

  if (logits.length !== width * height) {
    throw new Error('Segmentation worker returned a mask that does not match its size')
  }

  return { width, height, score: reply.score, logits }
}

type SendRequest = (message: RequestMessage, transfer: Transferable[]) => Promise<SessionReply>

function trackWorker(worker: Worker): SendRequest {
  const pending = new Map<number, PendingReply>()
  let nextId = 1

  function rejectAll(error: Error): void {
    for (const request of pending.values()) {
      request.reject(error)
    }

    pending.clear()
  }

  function request(message: RequestMessage, transfer: Transferable[]): Promise<SessionReply> {
    const id = nextId

    nextId += 1

    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject })
      worker.postMessage({ ...message, id }, transfer)
    })
  }

  worker.on('message', (message: unknown) => {
    const parsed = ReplySchema.safeParse(message)

    if (!parsed.success) {
      rejectAll(new Error('Segmentation worker sent an invalid reply'))

      return
    }

    const reply = parsed.data
    const waiter = pending.get(reply.id)

    if (isNil(waiter)) {
      return
    }

    pending.delete(reply.id)

    if (reply.type === 'error') {
      waiter.reject(new Error(reply.message))

      return
    }

    waiter.resolve(reply)
  })

  worker.on('error', (error: Error) => {
    rejectAll(error)
  })

  worker.on('exit', (code) => {
    rejectAll(new Error(`Segmentation worker exited with code ${code}`))
  })

  return request
}

function defaultWorker(): Worker {
  return new Worker(new URL('./session-worker.mjs', import.meta.url))
}

export function createSam2Client(params: Sam2ClientParams): Sam2Client {
  const { encoderPath, decoderPath, spawn } = params
  const worker = spawn?.() ?? defaultWorker()

  const request = trackWorker(worker)

  async function encode(tensor: Float32Array): Promise<Sam2Embeddings> {
    const expected = SEGMENT_MODEL_SIDE_PX * SEGMENT_MODEL_SIDE_PX * 3

    if (tensor.length !== expected) {
      throw new Error('Segmentation encoder needs a 1024 px three channel tensor')
    }

    const data = exactBuffer(tensor)

    const reply = await request(
      {
        type: 'encode',
        encoderPath,
        decoderPath,
        data,
      },
      [data],
    )

    if (reply.type !== 'encoded') {
      throw new Error('Segmentation worker returned the wrong reply for encode')
    }

    return {
      maps: reply.maps.map((map) => {
        return { dims: map.dims, data: new Float32Array(map.data) }
      }),
    }
  }

  async function decode(input: Sam2DecodeParams): Promise<Sam2Mask> {
    const { embeddings, points } = input
    const pointData = decodePoints(points)
    const pointBuffer = exactBuffer(pointData.points)
    const labelBuffer = exactBuffer(pointData.labels)
    const boxBuffer = exactBuffer(decodeBox(input.box))

    const maps = embeddings.maps.map((map) => {
      return { dims: map.dims, data: exactBuffer(map.data) }
    })

    const reply = await request(
      {
        type: 'decode',
        encoderPath,
        decoderPath,
        pointCount: points.length,
        points: pointBuffer,
        labels: labelBuffer,
        box: boxBuffer,
        maps,
      },
      [
        pointBuffer,
        labelBuffer,
        boxBuffer,
        ...maps.map((map) => {
          return map.data
        }),
      ],
    )

    return parseMask(reply)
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
    encode: (data) => {
      return withModel(modelId, (client: Sam2Client) => {
        return client.encode(data)
      })
    },
    decode: (params) => {
      return withModel(modelId, (client: Sam2Client) => {
        return client.decode(params)
      })
    },
  }
}
