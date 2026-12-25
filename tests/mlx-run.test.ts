import { isNil } from 'lodash-es'
import { describe, expect, it } from 'vitest'

import { MLX_ENDPOINT_ID } from '@/core/endpoints'
import { alignSize } from '@/core/mlx/align-size'
import type { MlxInstalledModel } from '@/core/mlx/installed-model'
import { estimateMlxMemoryBytes } from '@/core/mlx/memory'
import { modelPresetOf } from '@/core/mlx/model-options'
import { IMAGE_PRESETS } from '@/core/mlx/model-presets'
import { mlxModelIdOf, modelSize, runChoiceOf, runSettingsOf } from '@/core/mlx/model-variant'
import { NO_SETTINGS } from '@/core/mlx/run-settings'
import { lorasFor, upaiModelOf } from '@/core/mlx/upai-model'
import {
  type MlxSize,
  type MlxUserPreset,
  sizeIssue,
  userPresetIssue,
} from '@/core/mlx/user-preset'
import { presetIdFor } from '@/core/presets/custom'
import { mapImageModel } from '@/core/presets/custom/image'
import { renderPromptForApi } from '@/core/prompt-tokens'
import { UpaiModelSchema } from '@/core/protocol/upai'
import type { CustomEndpoint } from '@/core/schemas/custom-endpoint'
import { ImageInputSchema } from '@/core/schemas/image-record'
import { buildInputSchema } from '@/core/validation/video'

import { MLX_MODEL as MODEL, mlxModelFor as modelFor } from './helpers/mlx-model'
import { input as videoInput, wan } from './helpers/normalize-fixtures'

const LORA = {
  base: MODEL.base,
  scale: 0.5,
  steps: 8,
  guidance: null,
  scheduler: null,
  sigmas: null,
  trigger: 'fairy',
  role: null,
  isRenoised: false,
  minSigma: null,
}

const FANTASY: MlxInstalledModel = { ...MODEL, id: 'owner-lora', name: 'Fantasy', lora: LORA }

const WIDE: MlxUserPreset = {
  ...NO_SETTINGS,
  id: 'wide',
  name: 'Wide banner',
  resolution: '1920×640',
  loras: [{ id: FANTASY.id, strength: 80 }],
}

const IMAGE_INPUT = {
  presetId: 'custom.mlx.owner-model',
  prompt: 'a cat',
  count: 1,
  aspectRatio: '1:1',
  resolution: '1K',
  quality: null,
  background: null,
  references: [],
  seed: null,
}

const ENDPOINT: CustomEndpoint = {
  id: MLX_ENDPOINT_ID,
  label: 'MLX',
  badge: 'MLX',
  baseUrl: 'http://127.0.0.1:1',
  enabled: true,
  pricing: { mode: 'model', usd: 0 },
  instanceId: null,
  lastHealth: null,
}

const GB = 1_000_000_000

/** What the model reads after the app converted the tags. */
function promptFor(base: string): string {
  const { preset } = mapImageModel({
    endpoint: ENDPOINT,
    model: upaiModelOf(modelFor(base)),
    availability: { status: 'available', reason: null },
  })

  if (preset === null) {
    throw new Error('No preset')
  }

  return renderPromptForApi('Put @Image 2 on @Image 1', preset)
}

function aligned(base: string, size: MlxSize): MlxSize {
  const own = modelPresetOf(base)

  if (isNil(own)) {
    throw new Error(`No preset for ${base}`)
  }

  return alignSize(size, own)
}

function issueOf(patch: Partial<MlxUserPreset>, base = MODEL.base): string | null {
  return userPresetIssue({ ...WIDE, ...patch }, base)
}

describe('mlx run choices', () => {
  it('adds a resolution of the user to the menu, with one size for every shape', () => {
    const model = { ...MODEL, resolutions: [{ width: 1920, height: 640 }] }
    const { capabilities } = UpaiModelSchema.parse(upaiModelOf(model))

    expect(capabilities.resolutions.at(-1)).toBe('1920×640')

    for (const aspectRatio of capabilities.aspect_ratios) {
      const size = modelSize({ model, resolution: '1920×640', aspectRatio })

      expect(size).toEqual({ width: 1920, height: 640 })
    }
  })

  it('offers LoRAs and presets of the model only', () => {
    const model = { ...MODEL, presets: [WIDE] }
    const other = { ...FANTASY, lora: { ...LORA, base: 'other/model' } }
    const { capabilities } = upaiModelOf(model, lorasFor(model, [model, FANTASY, other]))

    expect(capabilities.loras).toEqual([{ id: 'owner-lora', name: 'Fantasy', trigger: 'fairy' }])

    expect(capabilities.presets?.[0]?.name).toBe('Wide banner')
    expect(mlxModelIdOf(presetIdFor(MLX_ENDPOINT_ID, MODEL.id))).toBe(MODEL.id)
    expect(upaiModelOf(modelFor('Comfy-Org/Lens')).capabilities.loras).toBeUndefined()
  })

  it('scales a LoRA by its strength and lets the preset win over what the LoRA needs', () => {
    const model = { ...MODEL, presets: [{ ...WIDE, steps: 6 }] }
    const installed = [model, FANTASY]
    const loras = [{ id: FANTASY.id, strength: 50 }]

    const mixed = runChoiceOf(model, {
      run: { preset: null, loras },
      installed,
      hasReferences: false,
    })

    const saved = runChoiceOf(model, {
      run: { preset: 'wide', loras },
      installed,
      hasReferences: false,
    })

    expect(mixed.loras[0]?.scale).toBe(0.25)
    expect(runSettingsOf(model, mixed).steps).toBe(8)
    expect(runSettingsOf(model, saved).steps).toBe(6)
    expect(runSettingsOf(model, { preset: null, loras: [], addOns: [] }).steps).toBe(4)

    expect(() => {
      return runChoiceOf(model, {
        run: { preset: 'gone', loras: [] },
        installed,
        hasReferences: false,
      })
    }).toThrow('no longer exists')
  })

  it('keeps the LoRA mix in both the image and the video request', () => {
    const local = { preset: null, loras: [{ id: FANTASY.id, strength: 50 }] }
    const video = buildInputSchema(wan).parse({ ...videoInput(), local })
    const image = ImageInputSchema.parse({ ...IMAGE_INPUT, local })

    expect(video.local).toEqual(local)
    expect(image.local).toEqual(local)
  })

  it('names references the way each model expects them', () => {
    expect(promptFor('Qwen/Qwen-Image-2.1')).toBe('Put <image2> on <image1>')
    expect(promptFor('briaai/Fibo-2.0-dev')).toBe('Put <image_2> on <image_1>')
    expect(promptFor('Qwen/Qwen-Image-Edit-2511')).toBe('Put Picture 2 on Picture 1')
    expect(promptFor(MODEL.base)).toBe('Put image 2 on image 1')
  })

  it('refuses values the model cannot use', () => {
    expect(issueOf({})).toBeNull()
    expect(issueOf({ guidance: 3 })).toContain('guidance')
    expect(issueOf({ steps: 8 }, 'Lightricks/LTX-2.5')).toContain('fixed')
    expect(sizeIssue({ width: 1001, height: 640 }, MODEL.base)).toContain('multiples of 16')
    expect(sizeIssue({ width: 8192, height: 8192 }, MODEL.base)).toContain('at most')
  })
})

describe('mlx sizes, LoRAs and memory', () => {
  it('aligns a size to what each model accepts', () => {
    expect(aligned(MODEL.base, { width: 1001, height: 635 })).toEqual({ width: 1008, height: 640 })

    expect(aligned('Qwen/Qwen-Image-2.1', { width: 1001, height: 635 })).toEqual({
      width: 992,
      height: 640,
    })

    expect(aligned('Lightricks/LTX-2.5', { width: 1000, height: 600 })).toEqual({
      width: 1024,
      height: 576,
    })

    // Too large: the shape stays, both sides shrink.
    expect(aligned('baidu/ERNIE-Image', { width: 4000, height: 2000 })).toEqual({
      width: 1456,
      height: 720,
    })

    expect(aligned('ideogram-ai/ideogram-4-fp8', { width: 3000, height: 500 }).width).toBe(2048)
  })

  it('aligns to a size every model accepts, whatever the user types', () => {
    const typed = [1, 255, 777, 1920, 5000, 8192]

    for (const base of [...Object.keys(IMAGE_PRESETS), 'lightricks/ltx-2.5']) {
      for (const width of typed) {
        for (const height of typed) {
          expect([base, width, height, sizeIssue(aligned(base, { width, height }), base)]).toEqual([
            base,
            width,
            height,
            null,
          ])
        }
      }
    }
  })

  it('estimates memory close to what was measured', () => {
    const image = { kind: 'image', weightsBytes: 4.6 * GB, seconds: null, decoder: null } as const

    const video = {
      kind: 'video',
      weightsBytes: 30.2 * GB,
      seconds: 5,
      isEnlarged: false,
      decoder: null,
    } as const

    const runs = [
      [{ ...image, width: 1024, height: 1024, isEnlarged: false }, 7.4],
      [{ ...image, width: 2048, height: 2048, isEnlarged: false }, 10],
      [{ ...image, width: 4096, height: 4096, isEnlarged: true }, 12],
      [{ ...video, width: 832, height: 448 }, 23.4],
      [{ ...video, width: 832, height: 448, seconds: 10 }, 19.4],
      [{ ...video, width: 1280, height: 704 }, 20.6],
      [{ ...video, width: 1280, height: 704, seconds: 10 }, 27.4],
      [{ ...video, width: 1920, height: 1088 }, 29.9],
      [{ ...video, width: 1280, height: 704, decoder: 'best' }, 51],
    ] as const

    for (const [shape, measured] of runs) {
      expect(
        Math.abs(
          estimateMlxMemoryBytes({
            ...shape,
            base: '',
            isH3: false,
            isStreamed: false,
            hasReferences: false,
            adapterBytes: 0,
          }) /
            GB /
            measured -
            1,
        ),
      ).toBeLessThan(0.1)
    }
  })
})
