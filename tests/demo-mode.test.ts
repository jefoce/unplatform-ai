import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  DEMO_FIXTURE_VERSION,
  type DemoCustomRun,
  type DemoFixtures,
  DemoFixturesSchema,
  type DemoGeneration,
  type DemoSettings,
} from '@/core/schemas/demo-fixtures'

vi.mock('@/server/secrets/keychain', () => {
  return {
    keychainBackend: async () => {
      throw new Error('keychain touched')
    },
  }
})

vi.mock('@/server/secrets/bridge', () => {
  return {
    KeychainUnavailableError: class extends Error {},
    bridgeBackend: () => {
      throw new Error('keychain bridge touched')
    },
  }
})

const ONE_PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
)

const ROOT = process.env.STORAGE_ROOT ?? ''
const FIXTURE_DIR = path.join(ROOT, 'demo-fixtures')
const MEDIA_DIR = path.join(ROOT, 'media')

function writeMedia(name: string, bytes: Buffer = ONE_PIXEL_PNG): void {
  fs.mkdirSync(MEDIA_DIR, { recursive: true })
  fs.writeFileSync(path.join(MEDIA_DIR, name), bytes)
}

function validFixtures(): DemoFixtures {
  return {
    version: DEMO_FIXTURE_VERSION,
    settings: {
      secrets: { OPENROUTER_API_KEY: 'sk-or-v1-****************abcd' },
    } satisfies DemoSettings,
    generations: [
      {
        kind: 'video',
        match: { fixtureId: 'demo-video' },
        output: { video: 'media/clip.mp4' },
        timeline: { pendingMs: 0, runningMs: 0 },
      },
      {
        kind: 'image',
        match: { presetId: 'minimax-h3-scale', prompt: 'a cat' },
        output: { images: ['media/frame.png'] },
        timeline: { pendingMs: 0, runningMs: 0 },
      },
    ] satisfies DemoGeneration[],
    tools: [
      {
        tool: 'upscale',
        kind: 'image',
        source: { recordId: 'rec-1', versionId: 'v1' },
        options: { scale: 2 },
        output: 'media/tool.png',
        runningMs: 0,
      },
    ],
    customEndpoint: {
      badge: 'DEMO',
      title: 'Demo ComfyUI',
      models: [{ kind: 'video', presetId: 'minimax-h3-scale', title: 'Minimax H3' }],
      runs: [
        {
          match: { presetId: 'minimax-h3-scale', prompt: 'a dog' },
          output: { video: 'media/clip.mp4' },
          timeline: { pendingMs: 0, runningMs: 0 },
        },
      ] satisfies DemoCustomRun[],
    },
  }
}

function writeFixtures(name: string, fixtures: unknown): string {
  const file = path.join(FIXTURE_DIR, name)

  fs.writeFileSync(file, JSON.stringify(fixtures))

  return file
}

async function loadDemo(fixtures: unknown, name = 'fixtures.json') {
  const file = writeFixtures(name, fixtures)

  vi.resetModules()
  process.env.DEMO_FIXTURES = file

  return import('@/server/demo/fixtures')
}

beforeEach(() => {
  fs.mkdirSync(FIXTURE_DIR, { recursive: true })
  writeMedia('clip.mp4', Buffer.from('fake-mp4'))
  writeMedia('frame.png')
  writeMedia('tool.png')
})

afterEach(() => {
  delete process.env.DEMO_FIXTURES
  delete process.env.UPAI_DESKTOP
})

describe('demo fixtures schema', () => {
  it('parses a valid file', () => {
    const result = DemoFixturesSchema.safeParse(validFixtures())

    expect(result.success).toBe(true)
  })

  it('reports the zod path of an invalid file', () => {
    const invalid = { ...validFixtures(), version: 2 }
    const result = DemoFixturesSchema.safeParse(invalid)

    expect(result.success).toBe(false)

    if (result.success) {
      throw new Error('expected parse failure')
    }

    expect(result.error.issues[0]?.path.join('.')).toBe('version')
  })

  it('reports a nested match path', () => {
    const invalid = {
      ...validFixtures(),
      generations: [
        {
          kind: 'video',
          output: { video: 'media/clip.mp4' },
          timeline: { pendingMs: 0, runningMs: 0 },
        },
      ],
    }

    const result = DemoFixturesSchema.safeParse(invalid)

    expect(result.success).toBe(false)

    if (result.success) {
      throw new Error('expected parse failure')
    }

    expect(result.error.issues[0]?.path.join('.')).toBe('generations.0.match')
  })
})

describe('demo fixture matching', () => {
  it('matches a generation by fixture id', async () => {
    const { matchGeneration } = await loadDemo(validFixtures())

    const match = matchGeneration({
      kind: 'video',
      presetId: 'openrouter-video',
      prompt: 'anything',
      fixtureId: 'demo-video',
    })

    expect(match?.output.video).toBe('media/clip.mp4')
  })

  it('matches a generation by preset and prompt', async () => {
    const { matchGeneration } = await loadDemo(validFixtures())

    const match = matchGeneration({
      kind: 'image',
      presetId: 'custom.demo-comfy.minimax-h3-scale',
      prompt: 'a cat',
    })

    expect(match?.output.images).toEqual(['media/frame.png'])
  })

  it('returns null for an unmatched generation', async () => {
    const { matchGeneration } = await loadDemo(validFixtures())

    const match = matchGeneration({
      kind: 'image',
      presetId: 'custom.demo-comfy.minimax-h3-scale',
      prompt: 'a horse',
    })

    expect(match).toBeNull()
  })

  it('matches a tool by input and options', async () => {
    const { matchTool } = await loadDemo(validFixtures())

    const match = matchTool({
      tool: 'upscale',
      source: { recordId: 'rec-1', versionId: 'v1' },
      options: { scale: 2 },
    })

    expect(match?.output).toBe('media/tool.png')
  })

  it('returns null for different tool options', async () => {
    const { matchTool } = await loadDemo(validFixtures())

    const match = matchTool({
      tool: 'upscale',
      source: { recordId: 'rec-1', versionId: 'v1' },
      options: { scale: 4 },
    })

    expect(match).toBeNull()
  })
})

describe('demo fixture paths', () => {
  it('rejects a path that leaves STORAGE_ROOT', async () => {
    const fixtures = validFixtures()
    const [first] = fixtures.generations

    if (!first) {
      throw new Error('missing generation')
    }

    first.output = { video: '../escape.mp4' }

    vi.resetModules()
    process.env.DEMO_FIXTURES = writeFixtures('escape.json', fixtures)

    await expect(import('@/server/demo/fixtures')).rejects.toThrow(/STORAGE_ROOT/)
  })

  it('rejects a path that does not exist', async () => {
    const fixtures = validFixtures()
    const [first] = fixtures.generations

    if (!first) {
      throw new Error('missing generation')
    }

    first.output = { video: 'media/missing.mp4' }

    vi.resetModules()
    process.env.DEMO_FIXTURES = writeFixtures('missing.json', fixtures)

    await expect(import('@/server/demo/fixtures')).rejects.toThrow(/does not exist/)
  })
})

describe('demo release guard', () => {
  it('turns demo mode off on the desktop sidecar', async () => {
    const file = writeFixtures('desktop.json', validFixtures())

    vi.resetModules()
    process.env.DEMO_FIXTURES = file
    process.env.UPAI_DESKTOP = '1'

    const demo = await import('@/server/demo/fixtures')
    const { isDemoMode } = await import('@/server/config/mock-mode')

    expect(demo.hasDemoFixtures()).toBe(true)
    expect(isDemoMode()).toBe(false)
  })
})

describe('demo secrets', () => {
  it('loads the masked key without touching the keychain', async () => {
    vi.resetModules()
    process.env.DEMO_FIXTURES = writeFixtures('secrets.json', validFixtures())

    const { __resetSecretsForTests, getSecret, secretsReady } = await import('@/server/secrets')

    __resetSecretsForTests()
    await secretsReady()

    expect(getSecret('OPENROUTER_API_KEY')).toBe('sk-or-v1-****************abcd')
  })
})
