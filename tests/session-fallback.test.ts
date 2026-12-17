import { afterEach, describe, expect, it, vi } from 'vitest'

import { createSession, modelInputSize, runWithFallback } from '@/server/tools/onnx/session.mjs'

interface SessionStub {
  epUsed: string
}

function stubSession(): { release: () => Promise<void> } {
  return { release: async () => {} }
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('provider fallback', () => {
  it('keeps the preferred provider when the session builds', async () => {
    const create = vi.fn().mockResolvedValue(stubSession())

    const result = await createSession({
      ort: { InferenceSession: { create } },
      modelPath: '/models/isnet-general-use/isnet.onnx',
      options: { executionProviders: ['coreml'] },
      tool: 'matting',
    })

    expect(result.epUsed).toBe('coreml')
    expect(create).toHaveBeenCalledTimes(1)
  })

  it('retries cpu and reports the failed provider when creation fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    const create = vi
      .fn()
      .mockRejectedValueOnce(new Error('SaveModel Saving the CoreML model failed'))
      .mockResolvedValueOnce(stubSession())

    const result = await createSession({
      ort: { InferenceSession: { create } },
      modelPath: '/models/u2net/u2net.onnx',
      options: { executionProviders: ['coreml'] },
      tool: 'matting',
    })

    expect(result.epUsed).toBe('cpu')
    expect(create).toHaveBeenCalledTimes(2)
    expect(create.mock.calls[1]?.[1]).toMatchObject({ executionProviders: ['cpu'] })
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('u2net failed on coreml'))
  })

  it('retries cpu after the first run fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    const open = vi.fn(async (isCpuOnly: boolean): Promise<SessionStub> => {
      return { epUsed: isCpuOnly ? 'cpu' : 'coreml' }
    })

    const run = vi.fn(async (session: SessionStub) => {
      if (session.epUsed === 'coreml') {
        throw new Error('CoreML run failed')
      }

      return 'mask'
    })

    const close = vi.fn(async () => {})

    const result = await runWithFallback({
      open,
      run,
      close,
      tool: 'matting',
      modelPath: '/models/u2net/u2net.onnx',
    })

    expect(result).toEqual({ value: 'mask', epUsed: 'cpu' })
    expect(open).toHaveBeenLastCalledWith(true)
    expect(close).toHaveBeenCalledTimes(1)
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('u2net failed on coreml'))
  })

  it('retries cpu when an accelerator returns a flat mask', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    const open = vi.fn(async (isCpuOnly: boolean): Promise<SessionStub> => {
      return { epUsed: isCpuOnly ? 'cpu' : 'coreml' }
    })

    const run = vi.fn(async (session: SessionStub) => {
      return { isUsable: session.epUsed === 'cpu' }
    })

    const close = vi.fn(async () => {})

    const result = await runWithFallback({
      open,
      run,
      close,
      tool: 'matting',
      modelPath: '/models/u2net/u2net.onnx',
      isUsable: (value: { isUsable: boolean }) => {
        return value.isUsable
      },
    })

    expect(result).toEqual({ value: { isUsable: true }, epUsed: 'cpu' })
    expect(open).toHaveBeenLastCalledWith(true)
    expect(close).toHaveBeenCalledTimes(1)
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('the result is unusable'))
  })
})

describe('model input size', () => {
  it('reads a fixed height and width from the session', () => {
    const session = { inputMetadata: [{ isTensor: true, shape: [1, 3, 320, 320] }] }

    expect(modelInputSize(session, 1024)).toEqual({ width: 320, height: 320 })
  })

  it('falls back to the dynamic side for a symbolic shape', () => {
    const session = { inputMetadata: [{ isTensor: true, shape: [1, 3, 'height', 'width'] }] }

    expect(modelInputSize(session, 1024)).toEqual({ width: 1024, height: 1024 })
  })
})
