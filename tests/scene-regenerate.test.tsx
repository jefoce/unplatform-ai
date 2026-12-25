// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { regenerateItem } from '@/features/history/actions/regenerate-actions'
import { resetReuseSwaps } from '@/features/shared/reuse-swap'
import type * as ImagesModule from '@/lib/api/images'

import { START_FORMAT } from '../src/core/scene/clip'
import type { SceneSettings } from '../src/core/scene/scene-settings'
import type { InputSnapshot } from '../src/core/schemas/generation-record'
import type { ImageRecord } from '../src/core/schemas/image-record'
import type { UploadItem } from '../src/core/schemas/upload-item'
import { imageItems } from '../src/lib/feed/image-items'
import { itemOf, record } from './helpers/history'
import { required } from './helpers/required'

const mocks = vi.hoisted(() => {
  return {
    createGeneration: vi.fn(),
    createImage: vi.fn(),
    getGeneration: vi.fn(),
    getImage: vi.fn(),
    confirm: vi.fn(),
    toastError: vi.fn(),
    saveRender: vi.fn(),
  }
})

vi.mock('@/lib/api/generations', () => {
  return {
    createGeneration: mocks.createGeneration,
    getGeneration: mocks.getGeneration,
    fetchUploadsByIds: vi.fn().mockResolvedValue([]),
  }
})

vi.mock('@/lib/api/images', async (importOriginal) => {
  const actual = await importOriginal<typeof ImagesModule>()

  return { ...actual, createImage: mocks.createImage, getImage: mocks.getImage }
})

vi.mock('@/lib/api/scenes', () => {
  return { lookupScene: vi.fn().mockResolvedValue({ upload: null, hash: '' }) }
})

vi.mock('@/features/scene/scene-stage', () => {
  const stage = { resize: vi.fn(), dispose: vi.fn() }

  return { CHARACTER_URL: '', SceneStage: { create: vi.fn().mockResolvedValue(stage) } }
})

vi.mock('@/features/scene/scene-output', () => {
  return { saveRender: mocks.saveRender }
})

vi.mock('@/ui/confirm', () => {
  return { confirmAction: mocks.confirm }
})

vi.mock('@/lib/history-feed-refresh', () => {
  return { refreshHistoryFeeds: vi.fn(async () => {}) }
})

vi.mock('@/lib/image-feed-refresh', () => {
  return { refreshImages: vi.fn(async () => {}) }
})

vi.mock('@/lib/api/credits', () => {
  return { refreshCredits: vi.fn(async () => {}) }
})

vi.mock('@/lib/notify', () => {
  return { toastError: mocks.toastError }
})

vi.mock('sonner', () => {
  return {
    toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), loading: vi.fn(), dismiss: vi.fn() },
  }
})

const OLD = '3f2504e0-4f89-41d3-9a0c-0305e82c3311'
const NEW = '3f2504e0-4f89-41d3-9a0c-0305e82c3312'
const SCENE = '3f2504e0-4f89-41d3-9a0c-0305e82c3313'

const SETTINGS: SceneSettings = {
  look: 1,
  output: 'grey',
  shot: { kind: 'still', at: 0 },
  document: {
    look: 'clay',
    light: 'day',
    format: START_FORMAT,
    framing: { target: [0, 1, 0], distance: 4, azimuthDeg: 0, elevationDeg: 0, fovDeg: 34 },
    move: { kind: 'static', amount: 0, ease: 'linear', shake: 0 },
    objects: [],
  },
}

const SNAPSHOT: InputSnapshot = {
  [OLD]: {
    kind: 'image',
    originalName: 'Shot.png',
    source: 'file',
    scene: { sceneId: SCENE, hash: 'a'.repeat(64), settings: SETTINGS },
  },
}

const REMADE = { id: NEW, kind: 'image', originalName: 'Shot.png', ext: '.png' } as UploadItem

function videoRun() {
  const base = record('video-3d')

  return itemOf({ ...base, input: { ...base.input, references: [OLD] }, inputsSnapshot: SNAPSHOT })
}

function imageRun() {
  const image: ImageRecord = {
    id: '3f2504e0-4f89-41d3-9a0c-0305e82c3301',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    status: 'failed',
    provider: 'openrouter',
    preset: { id: 'gpt-image-2.5-sunburst', title: 'GPT Image 2.5 Sunburst', slug: 'sunburst' },
    input: {
      presetId: 'gpt-image-2.5-sunburst',
      prompt: 'a cat',
      count: 1,
      aspectRatio: '1:1',
      resolution: null,
      quality: 'high',
      background: 'auto',
      references: [OLD],
      seed: null,
    },
    inputsSnapshot: SNAPSHOT,
    outputs: [
      { id: '3f2504e0-4f89-41d3-9a0c-0305e82c3302', index: 0, status: 'failed', error: 'No' },
    ],
    seedUsed: 1,
    cost: {
      pricingVersion: 0,
      currency: 'USD',
      unit: 'token',
      estimatedUsd: 0.2,
      actualUsd: null,
      priceSource: 'mock',
      billed: null,
    },
  }

  return required(imageItems(image)[0], 'image item')
}

beforeEach(() => {
  resetReuseSwaps()
  vi.clearAllMocks()
  mocks.getGeneration.mockResolvedValue({ inputsSnapshot: SNAPSHOT })
  mocks.getImage.mockResolvedValue({ inputsSnapshot: SNAPSHOT })
  mocks.createGeneration.mockResolvedValue({ id: 'made' })
  mocks.createImage.mockResolvedValue({ id: 'made' })
  mocks.saveRender.mockResolvedValue({ upload: REMADE })
})

describe.each([
  { name: 'video', run: videoRun, create: mocks.createGeneration },
  { name: 'image', run: imageRun, create: mocks.createImage },
])('running a $name again after its 3D file was deleted', ({ run, create }) => {
  it('sends nothing when the new look is refused', async () => {
    mocks.confirm.mockResolvedValue(false)
    await regenerateItem(run())

    expect(mocks.confirm).toHaveBeenCalledOnce()
    expect(mocks.saveRender).not.toHaveBeenCalled()
    expect(create).not.toHaveBeenCalled()
    expect(mocks.toastError).toHaveBeenCalledOnce()
  })

  it('sends the new file once it is accepted', async () => {
    mocks.confirm.mockResolvedValue(true)
    await regenerateItem(run())

    expect(create).toHaveBeenCalledOnce()

    const sent = JSON.stringify(create.mock.calls[0]?.[0])

    expect(sent).toContain(NEW)
    expect(sent).not.toContain(OLD)
  })
})
