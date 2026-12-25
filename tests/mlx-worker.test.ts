import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { NO_SETTINGS } from '@/core/mlx/run-settings'
import { acceptMemory } from '@/server/mlx/memory-guard'
import { setMlxMemoryLimit } from '@/server/mlx/service'
import { runMlx, type RunMlxParams, stopMlxWorker } from '@/server/mlx/worker'
import { availableMemoryBytes } from '@/server/system/available-memory'
import { setFreeMemoryProbe } from '@/server/tools/onnx/memory-probe'

import { MLX_MODEL } from './helpers/mlx-model'

const IDLE_MS = 5 * 60_000

class FakeChild extends EventEmitter {
  stdin = new PassThrough()
  stdout = new PassThrough()
  stderr = new PassThrough()
  killed = false

  kill(): void {
    this.killed = true
    this.emit('exit')
  }
}

const engine = vi.hoisted(() => {
  return { children: [] as unknown[], loadReplies: [] as string[], temps: [] as string[] }
})

vi.mock('node:child_process', async (original) => {
  return {
    ...(await original<object>()),
    spawn: (_file: string, _args: string[], options: { env: { TMPDIR: string } }) => {
      const child = new FakeChild()

      engine.children.push(child)
      engine.temps.push(options.env.TMPDIR)

      child.stdin.on('data', (chunk: Buffer) => {
        const message = JSON.parse(chunk.toString('utf8')) as { type: string }
        const done = JSON.stringify({ type: 'done', id: 'job', peakBytes: 1 })
        const isLoad = message.type === 'load'
        const reply = isLoad ? engine.loadReplies.shift() : done

        child.stdout.write(`${reply ?? '{"type":"loaded"}'}\n`)
      })

      return child
    },
  }
})

vi.mock('@/server/mlx/stay-awake', () => {
  return {
    stayAwake: () => {
      return doNothing
    },
  }
})

function doNothing(): void {}

function runOf(width = 1024): RunMlxParams {
  return {
    model: MLX_MODEL,
    choice: { preset: null, loras: [], addOns: [] },
    hasReferences: false,
    settings: NO_SETTINGS,
    jobId: 'job',
    prompt: 'a cat',
    width,
    height: 1024,
    seconds: null,
    seed: 1,
    images: [],
    endImage: null,
    audio: null,
    references: [],
    output: '/tmp/none.png',
    signal: new AbortController().signal,
    onProgress: doNothing,
  }
}

function setFree(bytes: number): void {
  setFreeMemoryProbe(() => {
    return bytes
  })
}

beforeEach(async () => {
  await setMlxMemoryLimit(null)
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  engine.children = []
  engine.loadReplies = []
  setFree(500e9)
})

afterEach(() => {
  stopMlxWorker()
  vi.useRealTimers()
  setFreeMemoryProbe(availableMemoryBytes)
})

describe('mlx worker', () => {
  it('loads again after a load that failed', async () => {
    engine.loadReplies = ['{"type":"error","id":null,"message":"broken"}']

    await expect(runMlx(runOf())).rejects.toThrow('broken')
    await runMlx(runOf())

    expect(engine.children).toHaveLength(2)
  })

  it('reuses a loaded model, and frees it after a refused run too', async () => {
    await runMlx(runOf())
    await runMlx(runOf())
    expect(engine.children).toHaveLength(1)

    setFree(0)
    await expect(runMlx({ ...runOf(), width: 4096, height: 4096 })).rejects.toThrow('memory')
    await vi.advanceTimersByTimeAsync(IDLE_MS + 1)

    expect(engine.children[0]).toMatchObject({ killed: true })
  })

  it('starts a run above the limit only with the approval that fits what is short', async () => {
    const run = { ...runOf(), width: 2048, height: 2048 }
    const bytes = 100e9

    await setMlxMemoryLimit(4)
    await expect(runMlx(run)).rejects.toThrow('your limit of 4 GB')

    // The window spoke of the limit only. That holds while the memory is there.
    acceptMemory(run, { bytes, hasSwap: false })
    await runMlx(run)
    expect(engine.children).toHaveLength(1)

    stopMlxWorker()
    setFree(1e9)
    await expect(runMlx(run)).rejects.toThrow('swap')
    expect(engine.children).toHaveLength(1)

    acceptMemory(run, { bytes, hasSwap: true })
    await runMlx(run)
    expect(engine.children).toHaveLength(2)
  })

  it('keeps temporary files of Python where the app cleans up', async () => {
    await runMlx(runOf())

    expect(engine.temps.at(-1)).toContain('mlx-work/tmp-')
  })
})
