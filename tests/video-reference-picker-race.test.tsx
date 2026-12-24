// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { UploadItem } from '@/core/schemas/upload-item'
import { ReferencesBox } from '@/features/generator/references/ReferencesBox'
import { useGeneratorStore } from '@/features/generator/store/store'
import {
  type PickerOutputCandidate,
  type PickerOutputMode,
  useMediaPickerStore,
} from '@/features/media-picker/picker/store'

import { required } from './helpers/required'
import { upload } from './helpers/validation-fixtures'

const createUpload = vi.hoisted(() => {
  return vi.fn()
})

vi.mock('@/lib/api/images', () => {
  return { createImageOutputUpload: createUpload }
})

vi.mock('sonner', () => {
  return { toast: { success: vi.fn(), error: vi.fn() } }
})

class Observer {
  observe() {}
  unobserve() {}
  disconnect() {}
}

function candidate(id: string): PickerOutputCandidate {
  return { recordId: id, outputId: `${id}-output`, recordKind: 'image', favorite: false }
}

function linkOf(id: string): UploadItem {
  return upload(`${id}-upload`, 'image', {
    sourceRecordId: id,
    refVersionId: null,
    sourceOutputId: `${id}-output`,
  })
}

function openPicker(): PickerOutputMode {
  render(<ReferencesBox />)
  fireEvent.click(required(screen.getAllByRole('button').at(0), 'add button'))

  return required(useMediaPickerStore.getState().request?.output, 'output mode')
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', Observer)
  vi.stubGlobal('IntersectionObserver', Observer)
  createUpload.mockReset()
  useMediaPickerStore.getState().close()

  useGeneratorStore.setState({
    tab: 'references',
    presetId: 'seedance-2.5',
    references: [],
    uploadsById: {},
  })
})

describe('two pending video references', () => {
  it('keeps each tile on its own upload when the links finish in reverse', async () => {
    const links = {
      a: Promise.withResolvers<UploadItem>(),
      b: Promise.withResolvers<UploadItem>(),
    }

    createUpload.mockImplementation((params: { recordId: 'a' | 'b' }) => {
      return links[params.recordId].promise
    })

    const output = openPicker()
    const first = output.onToggle?.(candidate('a'))
    const second = output.onToggle?.(candidate('b'))
    const repeated = output.onToggle?.(candidate('a'))

    links.b.resolve(linkOf('b'))
    await second
    links.a.resolve(linkOf('a'))
    await Promise.all([first, repeated])

    expect(createUpload).toHaveBeenCalledTimes(2)
    expect(useGeneratorStore.getState().references).toEqual(['b-upload', 'a-upload'])
    expect(output.selection?.attachedId(candidate('a'))).toBe('a-upload')
    expect(output.selection?.attachedId(candidate('b'))).toBe('b-upload')

    await output.onToggle?.(candidate('a'))
    expect(useGeneratorStore.getState().references).toEqual(['b-upload'])
  })
})
