#!/usr/bin/env node
// Dev-only probe. Builds a tiny ONNX model in memory, so the runtime runs
// without a network fetch or a model file in the repo.
import { readFile } from 'node:fs/promises'

import ort from 'onnxruntime-node'

const SHAPE = [1, 3, 4, 4]
const SHOULD_SELF_TEST = process.argv.includes('--self-test')
const MODEL_INDEX = process.argv.indexOf('--model')
const MODEL_PATH = MODEL_INDEX === -1 ? undefined : process.argv[MODEL_INDEX + 1]

function varint(value) {
  const bytes = []
  let rest = BigInt(value)

  while (rest > 127n) {
    bytes.push(Number((rest & 127n) | 128n))
    rest >>= 7n
  }

  return Buffer.from([...bytes, Number(rest)])
}

function msg(tag, value) {
  const body = Buffer.isBuffer(value) ? value : Buffer.from(String(value))

  return Buffer.concat([varint((tag << 3) | 2), varint(body.length), body])
}

function int(tag, value) {
  return Buffer.concat([varint(tag << 3), varint(value)])
}

function shape(dims) {
  return Buffer.concat(dims.map((dim) => msg(1, int(1, dim))))
}

function valueInfo(name, dims) {
  const tensor = Buffer.concat([int(1, 1), msg(2, shape(dims))])

  return Buffer.concat([msg(1, name), msg(2, msg(1, tensor))])
}

/**
 * A single Identity node keeps the self-test exact.
 * The output must equal the input bit for bit.
 */
function buildModel() {
  const node = Buffer.concat([msg(1, 'x'), msg(2, 'y'), msg(4, 'Identity')])
  const graph = Buffer.concat([
    msg(1, node),
    msg(2, 'probe'),
    msg(11, valueInfo('x', SHAPE)),
    msg(12, valueInfo('y', SHAPE)),
  ])

  return Buffer.concat([int(1, 8), msg(2, 'onnx-probe'), msg(7, graph), msg(8, int(2, 13))])
}

function tensorFromMetadata(metadata) {
  if (!metadata.isTensor) {
    throw new Error(`input ${metadata.name} is not a tensor`)
  }

  const dims = metadata.shape.map((dim) => (typeof dim === 'number' && dim > 0 ? dim : 1))
  const size = dims.reduce((total, dim) => total * dim, 1)

  if (metadata.type === 'float32') {
    return new ort.Tensor('float32', new Float32Array(size), dims)
  }

  if (metadata.type === 'int64') {
    return new ort.Tensor('int64', new BigInt64Array(size), dims)
  }

  throw new Error(`unsupported input type ${metadata.type}`)
}

async function main() {
  const source = MODEL_PATH ? await readFile(MODEL_PATH) : buildModel()
  const createStart = performance.now()
  const session = await ort.InferenceSession.create(source, { executionProviders: ['cpu'] })
  const sessionCreateMs = performance.now() - createStart
  const size = SHAPE.reduce((total, dim) => total * dim, 1)
  const data = Float32Array.from({ length: size }, (_, index) => index / 10)
  const generated = new ort.Tensor('float32', data, SHAPE)
  const input = MODEL_PATH ? tensorFromMetadata(session.inputMetadata[0]) : generated
  const runStart = performance.now()
  const output = (await session.run({ [session.inputNames[0]]: input }))[session.outputNames[0]]
  const runMs = performance.now() - runStart

  console.log(
    JSON.stringify({
      onnxVersion: ort.env.versions.node ?? ort.env.versions.common,
      executionProvidersAvailable: ort.listSupportedBackends().map((backend) => backend.name),
      sessionCreateMs: Math.round(sessionCreateMs),
      runMs: Math.round(runMs),
      inputShape: [...input.dims],
      outputShape: [...output.dims],
    }),
  )

  const isMatch =
    !SHOULD_SELF_TEST ||
    MODEL_PATH !== undefined ||
    input.data.every((value, index) => value === output.data[index])

  await session.release()

  if (!isMatch) {
    throw new Error('self-test failed: output does not match input')
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
