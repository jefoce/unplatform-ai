// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { EditStack, EditVersion } from '@/core/schemas/edit-stack'
import { type MaskRefItem, useMaskRefsStore } from '@/features/shared/mask-refs-store'
import type { MaskAreaItem } from '@/features/tools/mask/mask-area-model'
import { MaskLayerRow } from '@/features/tools/mask/mask-layer-row'
import { MaskLayersList } from '@/features/tools/mask/mask-layers-list'

import { upload } from './helpers/validation-fixtures'

const mock = vi.hoisted(() => {
  return {
    stack: null as EditStack | null,
  }
})

vi.mock('@/features/media-picker/references/use-record-versions', () => {
  return {
    useRecordVersions: () => {
      return mock.stack
    },
  }
})

class Observer {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const RECORD_ID = 'rec1'
const REF_UPLOAD = upload('u1', 'image', { sourceRecordId: RECORD_ID, refVersionId: 'v1' })

function refItem(): MaskRefItem {
  return { id: 'u1', label: 'Image 2', src: '/api/media/uploads/u1', upload: REF_UPLOAD }
}

const AREA_A: MaskAreaItem = {
  id: 'area-a',
  shape: 'rect',
  rect: { x: 0.1, y: 0.1, w: 0.2, h: 0.2 },
  refId: 'u1',
  refVersionId: null,
  mask: null,
}

const AREA_B: MaskAreaItem = {
  ...AREA_A,
  id: 'area-b',
  rect: { x: 0.5, y: 0.5, w: 0.2, h: 0.2 },
}

function version(id: string, label: string): EditVersion {
  return {
    id,
    parentId: null,
    toolId: 'upscale',
    file: `${id}.png`,
    width: 512,
    height: 512,
    hasAlpha: false,
    label,
    createdAt: '2026-01-01T00:00:00.000Z',
    status: 'completed',
  }
}

function stackOf(versions: EditVersion[]): EditStack {
  const [cover] = versions

  if (cover === undefined) {
    throw new Error('A stack needs one version')
  }

  return { recordId: RECORD_ID, coverId: cover.id, versions }
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', Observer)
  vi.stubGlobal('IntersectionObserver', Observer)
  useMaskRefsStore.getState().setItems([refItem()])
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  useMaskRefsStore.getState().setItems([])
})

describe('mask layers', () => {
  it('renders one row per layer and shares one reference across rows', () => {
    render(
      <MaskLayersList
        areas={[AREA_A, AREA_B]}
        activeId="area-a"
        width={100}
        height={100}
        onAdd={vi.fn()}
        onSelect={vi.fn()}
        onDelete={vi.fn()}
        onDropUpload={vi.fn()}
        onReplaceVersion={vi.fn()}
      />,
    )

    expect(document.querySelectorAll('[data-mask-layer-row]')).toHaveLength(2)
    expect(document.querySelectorAll('[data-mask-layer-ref]')).toHaveLength(2)
    expect(screen.getByText('Layer 1')).toBeTruthy()
    expect(screen.getByText('Layer 2')).toBeTruthy()
  })

  it('selects a layer row and deletes it separately', () => {
    const onSelect = vi.fn()
    const onDelete = vi.fn()

    render(
      <MaskLayersList
        areas={[AREA_A, AREA_B]}
        activeId="area-a"
        width={100}
        height={100}
        onAdd={vi.fn()}
        onSelect={onSelect}
        onDelete={onDelete}
        onDropUpload={vi.fn()}
        onReplaceVersion={vi.fn()}
      />,
    )

    const row = screen.getByText('Layer 2').closest<HTMLElement>('[data-mask-layer-row]')

    if (row === null) {
      throw new Error('Layer 2 has no row')
    }

    fireEvent.click(row)
    fireEvent.click(screen.getByRole('button', { name: 'Delete layer 2' }))

    expect(onSelect).toHaveBeenCalledWith('area-b')
    expect(onDelete).toHaveBeenCalledWith('area-b')
  })

  it('shows a version chip for a linked reference', () => {
    mock.stack = stackOf([version('v1', 'Original'), version('v2', 'Upscale')])

    render(
      <MaskLayerRow
        area={AREA_A}
        number={1}
        reference={refItem()}
        width={100}
        height={100}
        isSelected={false}
        onSelect={vi.fn()}
        onDelete={vi.fn()}
        onDropUpload={vi.fn()}
        onReplaceVersion={vi.fn()}
      />,
    )

    expect(screen.getByRole('button', { name: /choose a reference version/u })).toBeTruthy()
  })
})

describe('mask layer without a reference', () => {
  it('names a layer without a reference and adds one from the button', () => {
    const onAdd = vi.fn()

    render(
      <MaskLayersList
        areas={[{ ...AREA_A, id: 'area-c', refId: null, refVersionId: null }]}
        activeId="area-c"
        width={100}
        height={100}
        onAdd={onAdd}
        onSelect={vi.fn()}
        onDelete={vi.fn()}
        onDropUpload={vi.fn()}
        onReplaceVersion={vi.fn()}
      />,
    )

    expect(screen.queryByText('No ref')).toBeNull()
    expect(screen.getByText('Layer 1')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '+ Layer' }))
    expect(onAdd).toHaveBeenCalledOnce()
  })
})

describe('mask layer keyboard', () => {
  it('selects the focused row with Enter and Space', () => {
    const onSelect = vi.fn()

    render(
      <MaskLayersList
        areas={[AREA_A, AREA_B]}
        activeId="area-a"
        width={100}
        height={100}
        onAdd={vi.fn()}
        onSelect={onSelect}
        onDelete={vi.fn()}
        onDropUpload={vi.fn()}
        onReplaceVersion={vi.fn()}
      />,
    )

    const row = screen.getByText('Layer 2').closest<HTMLElement>('[data-mask-layer-row]')

    if (row === null) {
      throw new Error('Layer 2 has no row')
    }

    row.focus()
    fireEvent.keyDown(row, { key: 'Enter' })

    expect(onSelect).toHaveBeenLastCalledWith('area-b')

    fireEvent.keyDown(row, { key: ' ' })

    expect(onSelect).toHaveBeenCalledTimes(2)

    onSelect.mockClear()

    fireEvent.keyDown(screen.getByRole('button', { name: 'Delete layer 2' }), { key: 'Enter' })

    expect(onSelect).not.toHaveBeenCalled()
  })
})

describe('mask layer keyboard', () => {
  it('selects the focused row with Enter and Space', () => {
    const onSelect = vi.fn()

    render(
      <MaskLayersList
        areas={[AREA_A, AREA_B]}
        activeId="area-a"
        width={100}
        height={100}
        onAdd={vi.fn()}
        onSelect={onSelect}
        onDelete={vi.fn()}
        onDropUpload={vi.fn()}
        onReplaceVersion={vi.fn()}
      />,
    )

    const row = screen.getByText('Layer 2').closest<HTMLElement>('[data-mask-layer-row]')

    if (row === null) {
      throw new Error('Layer 2 has no row')
    }

    row.focus()
    fireEvent.keyDown(row, { key: 'Enter' })

    expect(onSelect).toHaveBeenLastCalledWith('area-b')

    fireEvent.keyDown(row, { key: ' ' })

    expect(onSelect).toHaveBeenCalledTimes(2)

    onSelect.mockClear()

    fireEvent.keyDown(screen.getByRole('button', { name: 'Delete layer 2' }), { key: 'Enter' })

    expect(onSelect).not.toHaveBeenCalled()
  })
})
