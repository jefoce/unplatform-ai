import { randomUUID } from 'node:crypto'

import { beforeEach, describe, expect, it, vi } from 'vitest'

import { WAN_30 } from '@/core/presets/video/wan/wan-3.0'
import type { CustomEndpoint } from '@/core/schemas/custom-endpoint'
import type { GenerationInput } from '@/core/schemas/generation-record'
import type { ImageGenerationInput } from '@/core/schemas/image-record'

import { imagePreset } from './helpers/image-presets'

const control = vi.hoisted(() => {
  return { limits: new Map<string, number>(), requestJson: vi.fn() }
})

vi.mock('@/server/health/endpoint-capacity', () => {
  return {
    getMaxRunning: (key: string) => {
      return control.limits.get(key) ?? 1
    },
  }
})

vi.mock('@/server/providers/custom/http', async () => {
  const actual = await vi.importActual<Record<string, unknown>>('@/server/providers/custom/http')

  return { ...actual, requestJson: control.requestJson }
})

const { createCustomImageProvider } = await import('@/server/providers/custom/image')
const { createCustomVideoProvider } = await import('@/server/providers/custom/video')
const { submitToolJob } = await import('@/server/providers/custom/tool-jobs')

function endpoint(id: string, instanceId: string): CustomEndpoint {
  return {
    id,
    label: id,
    badge: 'CU1',
    baseUrl: 'http://127.0.0.1:8188',
    enabled: true,
    pricing: { mode: 'model', usd: 0 },
    instanceId,
    lastHealth: null,
  }
}

const VIDEO_INPUT: GenerationInput = {
  presetId: WAN_30.id,
  tab: 'references',
  prompt: 'A boat',
  audio: false,
  duration: 5,
  aspectRatio: WAN_30.defaultAspectRatio,
  resolution: WAN_30.defaultResolution,
  quality: null,
  frames: { start: null, end: null },
  references: [],
  seed: null,
}

const IMAGE_INPUT: ImageGenerationInput = {
  presetId: 'seedream-5-0-flash',
  prompt: 'A boat',
  count: 1,
  aspectRatio: '1:1',
  resolution: null,
  quality: null,
  background: null,
  references: [],
  seed: null,
}

function sendVideo(target: CustomEndpoint): Promise<unknown> {
  return createCustomVideoProvider(target).submit({ input: VIDEO_INPUT, preset: WAN_30, media: {} })
}

function sendImage(target: CustomEndpoint): Promise<unknown> {
  return createCustomImageProvider(target)
    .generate({ preset: imagePreset('seedream-5-0-flash'), input: IMAGE_INPUT, references: [] })
    .catch(() => {})
}

function sendTool(target: CustomEndpoint): Promise<unknown> {
  return submitToolJob({
    endpoint: target,
    role: 'upscale',
    body: { model: 'one', prompt: '', input_references: [] },
    signal: new AbortController().signal,
    onSend: () => {},
  })
}

interface PostCounter {
  active: number
  peak: number
  total: number
}

let posts: PostCounter
let gate: PromiseWithResolvers<void>

beforeEach(() => {
  posts = { active: 0, peak: 0, total: 0 }
  gate = Promise.withResolvers<void>()
  control.limits.clear()

  control.requestJson.mockReset()

  control.requestJson.mockImplementation(async (params: { init: RequestInit }) => {
    if (params.init.method !== 'POST') {
      throw new Error('stop after the submit')
    }

    posts.active += 1
    posts.total += 1
    posts.peak = Math.max(posts.peak, posts.active)
    await gate.promise

    await new Promise((resolve) => {
      setTimeout(resolve, 0)
    })

    posts.active -= 1

    return { id: randomUUID(), status: 'pending', polling_url: 'http://local/poll' }
  })
})

async function settle(): Promise<void> {
  await new Promise((resolve) => {
    setTimeout(resolve, 20)
  })
}

describe('submit capacity of one pack instance', () => {
  it('shares one slot across aliases and all three families', async () => {
    const first = endpoint('alias-a', 'pack-one')
    const second = endpoint('alias-b', 'pack-one')
    const sends = [sendVideo(first), sendImage(second), sendTool(first), sendVideo(second)]

    await settle()
    expect(posts.total).toBe(1)

    gate.resolve()
    await Promise.all(sends)

    expect(posts.total).toBe(4)
    expect(posts.peak).toBe(1)
  })

  it('gives another instance its own slots', async () => {
    const sends = [
      sendVideo(endpoint('solo-a', 'pack-two')),
      sendTool(endpoint('solo-b', 'pack-three')),
    ]

    await settle()
    expect(posts.active).toBe(2)

    gate.resolve()
    await Promise.all(sends)
  })

  it('follows the reported limit', async () => {
    control.limits.set('pack-four', 2)
    const target = endpoint('wide', 'pack-four')
    const sends = [sendVideo(target), sendTool(target), sendVideo(target)]

    await settle()
    expect(posts.active).toBe(2)

    gate.resolve()
    await Promise.all(sends)
    expect(posts.peak).toBe(2)
  })

  it('drops a waiting image at shutdown and sends nothing for it', async () => {
    const target = endpoint('stopping', 'pack-five')
    const stop = new AbortController()
    const first = sendVideo(target)

    const waiting = createCustomImageProvider(target).generate({
      preset: imagePreset('seedream-5-0-flash'),
      input: IMAGE_INPUT,
      references: [],
      stopSignal: stop.signal,
    })

    const refused = expect(waiting).rejects.toThrow('Cancelled before it started')

    await settle()
    stop.abort()
    await refused

    gate.resolve()
    await first
    expect(posts.total).toBe(1)
  })
})
