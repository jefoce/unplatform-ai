import { afterEach, describe, expect, it } from 'vitest'

import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { openToolCleanUp } from '@/features/generator/generate/open-tool-clean-up'
import { openCleanUpEditor, useMaskEditorStore } from '@/features/tools/mask/mask-editor-store'

import { imageItem } from './helpers/image-details-fixture'

const SOURCE: ToolAvailabilityEntry = {
  role: 'clean_up',
  engine: 'builtin',
  endpointId: null,
  modelId: 'migan-512',
  title: 'Fast',
  kind: 'image',
  maskMax: 1,
  priceUsd: null,
  tier: 'fast',
  installed: true,
  outdated: false,
  minFreeMemoryMb: null,
  sizeBytes: null,
  toolOptions: [],
  restore: null,
  fps: null,
}

afterEach(() => {
  useMaskEditorStore.getState().close()
})

describe('clean up destination', () => {
  it('creates a new item for a tool-mode run', () => {
    openToolCleanUp({ item: imageItem(), versionId: 'version-one', source: SOURCE })

    expect(useMaskEditorStore.getState().request?.destination).toBe('new-item')
    expect(useMaskEditorStore.getState().request?.source).toEqual(SOURCE)
  })

  it('keeps the version destination for the history menu', () => {
    openCleanUpEditor(imageItem(), 'version-one')

    expect(useMaskEditorStore.getState().request?.destination).toBeUndefined()
  })
})
