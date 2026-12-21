import { createRequire } from 'node:module'

import { describe, expect, it } from 'vitest'

import {
  buildIdentityModel,
  type DeviceBenchmarkOrt,
  runDeviceBenchmark,
} from '@/server/engines/device-benchmark'

const require = createRequire(import.meta.url)

function realOrt(): DeviceBenchmarkOrt {
  return require('onnxruntime-node')
}

describe('device benchmark', () => {
  it('builds a tiny Identity model', () => {
    const model = buildIdentityModel()

    expect(Buffer.isBuffer(model)).toBe(true)
    expect(model.byteLength).toBeGreaterThan(20)
  })

  it('runs the generated model on the CPU session', async () => {
    const ort = realOrt()

    const session = await ort.InferenceSession.create(buildIdentityModel(), {
      executionProviders: ['cpu'],
    })

    const input = new ort.Tensor('float32', Float32Array.from([2.5]), [1, 1])
    const output = await session.run({ input })

    expect(output.output?.data[0]).toBe(2.5)
    await session.release?.()
  })

  it('measures one identity run from the injected runtime and clock', async () => {
    const ort = realOrt()
    const times = [100, 112.5]

    const now = () => {
      return times.shift() ?? 112.5
    }

    const elapsed = await runDeviceBenchmark({
      ort,
      providers: ['cpu'],
      now,
    })

    expect(elapsed).toBe(12.5)
  })
})
