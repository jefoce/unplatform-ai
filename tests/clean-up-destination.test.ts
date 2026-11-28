import { afterEach, describe, expect, it } from 'vitest'

import { openToolCleanUp } from '@/features/generator/generate/open-tool-clean-up'
import { openCleanUpEditor, useMaskEditorStore } from '@/features/tools/mask/mask-editor-store'

import { imageItem } from './helpers/image-details-fixture'

afterEach(() => {
  useMaskEditorStore.getState().close()
})

describe('clean up destination', () => {
  it('creates a new item for a tool-mode run', () => {
    openToolCleanUp({ item: imageItem(), versionId: 'version-one' })

    expect(useMaskEditorStore.getState().request?.destination).toBe('new-item')
  })

  it('keeps the version destination for the history menu', () => {
    openCleanUpEditor(imageItem(), 'version-one')

    expect(useMaskEditorStore.getState().request?.destination).toBeUndefined()
  })
})
