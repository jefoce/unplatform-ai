import { describe, expect, it } from 'vitest'

import type { MaskDoc } from '@/core/mask/areas'
import { refreshMaskPrompt, syncMaskDocPrompt } from '@/features/image-generator/mask-prompt'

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

describe('mask prompt body sync', () => {
  it('stores a prompt line body edit on the area', () => {
    const base = refreshMaskPrompt({
      preset: SEEDREAM_5_FLASH,
      doc: docWithRef(),
      uploads,
      currentPrompt: 'reuse the masked layers',
    })

    const edited = editAreaBody(base, 'keep it natural')

    const synced = syncMaskDocPrompt({
      preset: SEEDREAM_5_FLASH,
      doc: docWithRef(),
      uploads,
      prompt: edited,
    })

    expect(synced.areas[0]?.prompt).toBe('keep it natural')
  })

  it('keeps an untouched default area default after syncing the prompt line', () => {
    const base = refreshMaskPrompt({
      preset: SEEDREAM_5_FLASH,
      doc: docWithRef(),
      uploads,
      currentPrompt: 'reuse the masked layers',
    })

    const synced = syncMaskDocPrompt({
      preset: SEEDREAM_5_FLASH,
      doc: docWithRef(),
      uploads,
      prompt: base,
    })

    expect(synced.areas[0]?.prompt).toBeUndefined()
  })

  it('clears a custom area when the prompt line goes back to the default body', () => {
    const custom = docWithRef()
    const [area] = custom.areas

    if (area === undefined) {
      throw new Error('Missing area')
    }

    area.prompt = 'make it blue'

    const customBase = refreshMaskPrompt({
      preset: SEEDREAM_5_FLASH,
      doc: custom,
      uploads,
      currentPrompt: 'reuse the masked layers',
    })

    const defaultBase = refreshMaskPrompt({
      preset: SEEDREAM_5_FLASH,
      doc: docWithRef(),
      uploads,
      currentPrompt: 'reuse the masked layers',
    })

    const defaultLine =
      defaultBase.split('\n').find((line) => {
        return line.startsWith('Area ')
      }) ?? ''

    const defaultBody = defaultLine.slice(defaultLine.indexOf(': ') + 2)

    const synced = syncMaskDocPrompt({
      preset: SEEDREAM_5_FLASH,
      doc: custom,
      uploads,
      prompt: editAreaBody(customBase, defaultBody),
    })

    expect(synced.areas[0]?.prompt).toBe('')
  })
})
