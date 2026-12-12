import { describe, expect, it, vi } from 'vitest'

import type { UploadsById } from '@/core/api/uploads'
import type * as MaskAreas from '@/core/mask/areas'
import type { MaskDoc } from '@/core/mask/areas'
import { refreshMaskPrompt, startMaskPrompt } from '@/features/image-generator/mask-prompt'

import { SEEDREAM_5_FLASH } from '../src/core/presets/image/seedream/seedream-5-0-flash'

const buildCalls: Array<{ userText: string; areaCount: number }> = []

vi.mock('@/core/mask/areas', async (importOriginal) => {
  const actual = await importOriginal<typeof MaskAreas>()

  return {
    ...actual,
    maskAreaNumber: (doc: MaskDoc, areaId: string) => {
      return (
        doc.areas.findIndex((area) => {
          return area.id === areaId
        }) + 1
      )
    },
    maskRefUsages: (doc: MaskDoc) => {
      return doc.areas.some((area) => {
        return area.refId === 'extra'
      })
        ? [{ refId: 'extra', count: 1 }]
        : []
    },
  }
})

vi.mock('@/core/mask/prompt', () => {
  return {
    areaBodiesOf: () => {
      return new Map()
    },
    areaPromptLine: () => {
      return ''
    },
    buildMaskPrompt: (params: { userText: string; areas: unknown[] }) => {
      buildCalls.push({ userText: params.userText, areaCount: params.areas.length })

      const areaLines = params.areas.map((_area, index) => {
        return `Area ${String(index + 1)}`
      })

      return {
        prompt: [params.userText, ...areaLines].filter(Boolean).join('\n'),
        areaLines,
      }
    },
  }
})

function rectDoc(): MaskDoc {
  return {
    schemaVersion: 2,
    primaryImageId: 'primary',
    primaryVersionId: null,
    areas: [
      {
        id: 'area-1',
        shape: 'rect',
        rect: { x: 0, y: 0, w: 0.5, h: 0.5 },
        maskFile: 'mask-one',
        refId: 'extra',
        refVersionId: 'v1',
        createdAt: new Date(0).toISOString(),
      },
      {
        id: 'area-2',
        shape: 'rect',
        rect: { x: 0.5, y: 0.5, w: 0.5, h: 0.5 },
        maskFile: 'mask-two',
        refId: null,
        refVersionId: null,
        createdAt: new Date(0).toISOString(),
      },
    ],
  }
}

const uploads: UploadsById = {}

describe('mask prompt prefill', () => {
  it('builds the first prompt through the shared builder', () => {
    buildCalls.length = 0

    const prompt = startMaskPrompt({
      preset: SEEDREAM_5_FLASH,
      doc: rectDoc(),
      uploads,
      userText: 'keep the sky',
    })

    expect(prompt).toBe('keep the sky\nArea 1\nArea 2')
    expect(buildCalls[0]).toEqual({ userText: 'keep the sky', areaCount: 2 })
  })

  it('rewrites only the area lines and keeps the user text', () => {
    buildCalls.length = 0

    const prompt = refreshMaskPrompt({
      preset: SEEDREAM_5_FLASH,
      doc: rectDoc(),
      uploads,
      currentPrompt: 'keep the sky\nArea 1\nArea 2',
    })

    expect(buildCalls[0]).toEqual({ userText: 'keep the sky', areaCount: 2 })
    expect(prompt).toBe('keep the sky\nArea 1\nArea 2')
  })
})
