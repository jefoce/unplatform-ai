import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { MaskAreaItem } from '@/features/tools/mask/mask-area-model'
import { deleteMaskLayer } from '@/features/tools/mask/mask-delete-layer'
import type { MaskEditorRefs } from '@/features/tools/mask/use-mask-editor-refs'

const confirm = vi.hoisted(() => {
  return {
    confirmAction: vi.fn(),
  }
})

vi.mock('@/ui/confirm', () => {
  return confirm
})

function layer(id: string, refId: string | null): MaskAreaItem {
  return {
    id,
    shape: 'rect',
    rect: { x: 0, y: 0, w: 0.2, h: 0.2 },
    refId,
    refVersionId: null,
    prompt: '',
    mask: null,
  }
}

function editorRefs(): MaskEditorRefs {
  return {
    items: [],
    max: 4,
    modelSwitch: null,
    hasBridge: false,
    add: vi.fn(() => {
      return null
    }),
    remove: vi.fn(),
    replace: vi.fn(() => {
      return null
    }),
    switchModel: vi.fn(),
  }
}

beforeEach(() => {
  confirm.confirmAction.mockReset()
})

describe('delete mask layer', () => {
  it('asks before deleting and drops an unused reference', async () => {
    confirm.confirmAction.mockResolvedValue(true)

    const refs = editorRefs()
    const onDeleteArea = vi.fn()

    await deleteMaskLayer({
      areas: [layer('area-one', 'ref-1'), layer('area-two', null)],
      refUsage: { 'ref-1': 1 },
      refs,
      id: 'area-one',
      onDeleteArea,
    })

    expect(confirm.confirmAction).toHaveBeenCalledTimes(1)
    expect(onDeleteArea).toHaveBeenCalledWith('area-one')
    expect(refs.remove).toHaveBeenCalledWith('ref-1')
  })

  it('keeps the layer when the confirm is cancelled', async () => {
    confirm.confirmAction.mockResolvedValue(false)

    const refs = editorRefs()
    const onDeleteArea = vi.fn()

    await deleteMaskLayer({
      areas: [layer('area-one', 'ref-1')],
      refUsage: { 'ref-1': 1 },
      refs,
      id: 'area-one',
      onDeleteArea,
    })

    expect(onDeleteArea).not.toHaveBeenCalled()
    expect(refs.remove).not.toHaveBeenCalled()
  })

  it('keeps a reference that another layer still uses', async () => {
    confirm.confirmAction.mockResolvedValue(true)

    const refs = editorRefs()
    const onDeleteArea = vi.fn()

    await deleteMaskLayer({
      areas: [layer('area-one', 'ref-1')],
      refUsage: { 'ref-1': 2 },
      refs,
      id: 'area-one',
      onDeleteArea,
    })

    expect(onDeleteArea).toHaveBeenCalledWith('area-one')
    expect(refs.remove).not.toHaveBeenCalled()
  })
})
