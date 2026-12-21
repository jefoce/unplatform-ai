import 'server-only'

import { createRequire } from 'node:module'
import path from 'node:path'
import { performance } from 'node:perf_hooks'

import { isNil } from 'lodash-es'

import { findEnginePack } from '@/core/engines/engine-pack'

import { ensureCudaRuntime } from './cuda-runtime'
import { EnginePackError } from './errors'

const BENCHMARK_PACK_ID = 'onnxruntime-cuda'
const IR_VERSION = 8
const OPSET_VERSION = 13
const FLOAT_TENSOR_TYPE = 1

interface DeviceBenchmarkTensor {
  data: Float32Array
}

interface DeviceBenchmarkResult {
  output?: DeviceBenchmarkTensor
}

interface DeviceBenchmarkSession {
  run(feeds: Record<string, unknown>): Promise<DeviceBenchmarkResult>
  release?: () => Promise<void>
}

interface DeviceBenchmarkSessionOptions {
  executionProviders: string[]
}

interface DeviceBenchmarkSessionFactory {
  create(model: Buffer, options: DeviceBenchmarkSessionOptions): Promise<DeviceBenchmarkSession>
}

export interface DeviceBenchmarkOrt {
  Tensor: new (type: 'float32', data: Float32Array, dims: readonly number[]) => unknown
  InferenceSession: DeviceBenchmarkSessionFactory
}

interface RunDeviceBenchmarkParams {
  ort?: DeviceBenchmarkOrt
  providers?: readonly string[]
  now?: () => number
  model?: Buffer
}

/**
 * Builds a minimal ONNX Identity model on a [1, 1] float input.
 * The graph is encoded straight to protobuf bytes, no schema library needed.
 */
export function buildIdentityModel(): Buffer {
  const node = Buffer.concat([
    fieldString(1, 'input'),
    fieldString(2, 'output'),
    fieldString(3, 'identity'),
    fieldString(4, 'Identity'),
  ])

  const input = valueInfo('input')
  const output = valueInfo('output')

  const graph = Buffer.concat([
    fieldBytes(1, node),
    fieldString(2, 'identity-graph'),
    fieldBytes(11, input),
    fieldBytes(12, output),
  ])

  const opset = fieldVarint(2, OPSET_VERSION)

  return Buffer.concat([fieldVarint(1, IR_VERSION), fieldBytes(7, graph), fieldBytes(8, opset)])
}

/**
 * Creates a session, runs the Identity model once and returns elapsed ms.
 * Without an injected runtime it loads ORT from the CUDA overlay.
 */
export async function runDeviceBenchmark(params: RunDeviceBenchmarkParams = {}): Promise<number> {
  const ort = params.ort ?? (await loadOverlayOrt())
  const providers = params.providers ?? ['cuda', 'cpu']
  const model = params.model ?? buildIdentityModel()

  const now =
    params.now ??
    (() => {
      return performance.now()
    })

  const session = await ort.InferenceSession.create(model, {
    executionProviders: [...providers],
  })

  try {
    const tensor = new ort.Tensor('float32', Float32Array.from([1]), [1, 1])
    const started = now()
    const output = await session.run({ input: tensor })
    const elapsed = now() - started

    if (output.output?.data[0] !== 1) {
      throw new EnginePackError('file', 'Identity benchmark returned the wrong output')
    }

    return elapsed
  } finally {
    await session.release?.()
  }
}

async function loadOverlayOrt(): Promise<DeviceBenchmarkOrt> {
  const pack = findEnginePack(BENCHMARK_PACK_ID)

  if (isNil(pack)) {
    throw new EnginePackError('file', 'The CUDA engine pack is not registered')
  }

  const handle = await ensureCudaRuntime({ pack })
  const require = createRequire(path.join(handle.root, 'package.json'))
  const loaded: DeviceBenchmarkOrt = require(handle.indexJs)

  return loaded
}

function valueInfo(name: string): Buffer {
  const dimensions = Buffer.concat([fieldBytes(1, dimension(1)), fieldBytes(1, dimension(1))])
  const tensorType = Buffer.concat([fieldVarint(1, FLOAT_TENSOR_TYPE), fieldBytes(2, dimensions)])
  const type = fieldBytes(1, tensorType)

  return Buffer.concat([fieldString(1, name), fieldBytes(2, type)])
}

function dimension(value: number): Buffer {
  return fieldVarint(1, value)
}

function fieldVarint(fieldNumber: number, value: number): Buffer {
  return Buffer.concat([varint((fieldNumber << 3) | 0), varint(value)])
}

function fieldBytes(fieldNumber: number, body: Buffer): Buffer {
  return Buffer.concat([varint((fieldNumber << 3) | 2), varint(body.length), body])
}

function fieldString(fieldNumber: number, value: string): Buffer {
  return fieldBytes(fieldNumber, Buffer.from(value, 'utf8'))
}

function varint(value: number): Buffer {
  const bytes: number[] = []
  let remaining = value

  while (remaining > 0x7f) {
    bytes.push((remaining & 0x7f) | 0x80)
    remaining = Math.floor(remaining / 128)
  }

  bytes.push(remaining)

  return Buffer.from(bytes)
}
