import { describe, expect, it } from 'vitest'

import type { MaskDoc } from '@/core/mask/areas'
import { refreshMaskPrompt } from '@/features/image-generator/mask-prompt'

import { SEEDREAM_5_FLASH } from '../src/core/presets/image/seedream/seedream-5-0-flash'
import { upload, uploadsOf } from './helpers/validation-fixtures'

function docWithRef(): MaskDoc {
  return {
    schemaVersion: 2,
    primaryImageId: 'primary',
    primaryVersionId: null,
    areas: [
      {
        id: 'area-1',
        shape: 'rect',
        rect: { x: 0.38, y: 0.38, w: 0.25, h: 0.25 },
        maskFile: 'mask-one',
        refId: 'ref',
        refVersionId: null,
        createdAt: new Date(0).toISOString(),
      },
    ],
  }
}

const uploads = uploadsOf(upload('ref', 'image', { originalName: 'face.png' }))

function editAreaBody(prompt: string, body: string): string {
  const next = prompt.replace(/(Area \d+ \([^)]*\): )[^\n]*/, `$1${body}`)

  if (next === prompt) {
    throw new Error(`No area line in ${JSON.stringify(prompt)}`)
  }

  return next
}

describe('mask prompt refresh', () => {
  it('keeps an edited area body through repeated refreshes', () => {
    const base = refreshMaskPrompt({
      preset: SEEDREAM_5_FLASH,
      doc: docWithRef(),
      uploads,
      currentPrompt: 'reuse the masked layers',
    })

    const edited = editAreaBody(base, 'keep the face')

    const first = refreshMaskPrompt({
      preset: SEEDREAM_5_FLASH,
      doc: docWithRef(),
      uploads,
      currentPrompt: edited,
    })

    const second = refreshMaskPrompt({
      preset: SEEDREAM_5_FLASH,
      doc: docWithRef(),
      uploads,
      currentPrompt: first,
    })

    expect(first).toContain('keep the face')
    expect(second).toContain('keep the face')
  })

  it('drops an area body cleared in the popover', () => {
    const cleared = docWithRef()
    const [area] = cleared.areas

    if (area === undefined) {
      throw new Error('Missing area')
    }

    area.prompt = ''

    const base = refreshMaskPrompt({
      preset: SEEDREAM_5_FLASH,
      doc: docWithRef(),
      uploads,
      currentPrompt: 'reuse the masked layers',
    })

    const refreshed = refreshMaskPrompt({
      preset: SEEDREAM_5_FLASH,
      doc: cleared,
      uploads,
      currentPrompt: editAreaBody(base, 'make it blue'),
    })

    expect(refreshed).not.toContain('make it blue')
  })
})
