import fs from 'node:fs'
import path from 'node:path'

import { isNil } from 'lodash-es'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { mapCustomModel } from '@/core/presets/custom/from-capabilities'
import type { VideoPreset } from '@/core/presets/video/types'
import { UpaiModelListSchema } from '@/core/protocol/upai'
import { CustomEndpointSchema } from '@/core/schemas/custom-endpoint'
import {
  DEMO_FIXTURE_VERSION,
  type DemoCapabilities,
  type DemoCustomModel,
  type DemoFixtures,
} from '@/core/schemas/demo-fixtures'
import type { GenerationInput } from '@/core/schemas/generation-record'
import { validateInput } from '@/core/validation/video'

import minimaxFixture from './fixtures/custom/minimax-h3-models.json'
import { upload, uploadsOf } from './helpers/validation-fixtures'

const ROOT = process.env.STORAGE_ROOT ?? ''
const FIXTURE_DIR = path.join(ROOT, 'demo-fixtures')
const MEDIA_DIR = path.join(ROOT, 'media')
const PROMPT = 'round32 minimax h3 image reference'
const REFERENCE_ID = 'reference-image'

const ENDPOINT = CustomEndpointSchema.parse({
  id: 'demo-comfy',
  label: 'ComfyUI Demo',
  badge: 'DEMO',
  baseUrl: 'http://127.0.0.1:8188',
})

/**
 * The frames, references, duration and fps of the real MiniMax H3 base model.
 */
function realMinimaxCapabilities(): DemoCapabilities {
  const model = UpaiModelListSchema.parse(minimaxFixture).data.find((candidate) => {
    return candidate.id === 'minimax-h3-base'
  })

  if (isNil(model)) {
    throw new Error('minimax-h3-base fixture is missing')
  }

  const { frames, references, duration, fps } = model.capabilities

  if (isNil(frames) || isNil(duration) || isNil(fps)) {
    throw new Error('minimax-h3-base fixture lacks frames, duration or fps')
  }

  return { frames, references, duration, fps }
}

function modelWith(capabilities?: DemoCapabilities): DemoCustomModel {
  if (isNil(capabilities)) {
    return { kind: 'video', presetId: 'minimax-h3-scale', title: 'MiniMax H3' }
  }

  return { kind: 'video', presetId: 'minimax-h3-scale', title: 'MiniMax H3', capabilities }
}

function fixturesWith(capabilities?: DemoCapabilities): DemoFixtures {
  return {
    version: DEMO_FIXTURE_VERSION,
    settings: { secrets: {} },
    generations: [],
    tools: [],
    customEndpoint: {
      badge: 'DEMO',
      title: 'ComfyUI Demo',
      models: [modelWith(capabilities)],
      runs: [
        {
          match: { presetId: 'minimax-h3-scale', prompt: PROMPT },
          output: { video: 'media/clip.mp4' },
          timeline: { pendingMs: 0, runningMs: 0 },
        },
      ],
    },
  }
}

function writeMedia(name: string, bytes: Buffer): void {
  fs.mkdirSync(MEDIA_DIR, { recursive: true })
  fs.writeFileSync(path.join(MEDIA_DIR, name), bytes)
}

async function loadDemo(fixtures: DemoFixtures) {
  fs.mkdirSync(FIXTURE_DIR, { recursive: true })
  const file = path.join(FIXTURE_DIR, 'capabilities-fixtures.json')

  fs.writeFileSync(file, JSON.stringify(fixtures))
  vi.resetModules()
  process.env.DEMO_FIXTURES = file

  return import('@/server/demo/fixtures')
}

async function demoVideo(capabilities?: DemoCapabilities) {
  const { matchGeneration } = await loadDemo(fixturesWith(capabilities))
  const { customMockCatalog } = await import('@/server/providers/mock/custom-models')
  const catalog = customMockCatalog({ scenario: 'ready' })

  const model = catalog.video.find((candidate) => {
    return candidate.id === 'minimax-h3-scale'
  })

  if (isNil(model)) {
    throw new Error('demo catalog lost the MiniMax H3 video model')
  }

  const { preset } = mapCustomModel({ endpoint: ENDPOINT, model })

  if (isNil(preset) || !('duration' in preset)) {
    throw new Error('MiniMax H3 did not map to a video preset')
  }

  return { preset, matchGeneration }
}

function referenceInput(preset: VideoPreset): GenerationInput {
  return {
    presetId: preset.id,
    tab: 'references',
    prompt: PROMPT,
    audio: false,
    duration: 5,
    aspectRatio: preset.defaultAspectRatio,
    resolution: preset.defaultResolution,
    quality: null,
    frames: { start: null, end: null },
    references: [REFERENCE_ID],
    seed: null,
  }
}

beforeEach(() => {
  writeMedia('clip.mp4', Buffer.from('fake-mp4'))
})

afterEach(() => {
  delete process.env.DEMO_FIXTURES
  delete process.env.UPAI_DESKTOP
})

describe('demo MiniMax H3 references tab', () => {
  it('accepts one image reference with no start frame when the override is set', async () => {
    const { preset, matchGeneration } = await demoVideo(realMinimaxCapabilities())

    expect(preset.frames.startRequired).toBe(false)
    expect(preset.references.image).toBe(2)
    expect(preset.duration.max).toBe(15)

    const result = validateInput({
      input: referenceInput(preset),
      uploads: uploadsOf(upload(REFERENCE_ID, 'image')),
      preset,
    })

    expect(result.errors).not.toContain('A first frame is required')
    expect(result.ok).toBe(true)

    const match = matchGeneration({ kind: 'video', presetId: preset.id, prompt: PROMPT })

    expect(match?.output.video).toBe('media/clip.mp4')
  })

  it('still requires a first frame without the override', async () => {
    const { preset } = await demoVideo()

    expect(preset.frames.startRequired).toBe(true)

    const result = validateInput({
      input: referenceInput(preset),
      uploads: uploadsOf(upload(REFERENCE_ID, 'image')),
      preset,
    })

    expect(result.ok).toBe(false)
    expect(result.errors).toContain('A first frame is required')
  })
})
