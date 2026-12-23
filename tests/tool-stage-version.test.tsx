// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { EditVersion } from '@/core/schemas/edit-stack'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { useMenuTools } from '@/features/history/actions/use-menu-tools'
import {
  rememberEditVersions,
  stageVersionIdOf,
  useHistoryVersionStore,
} from '@/features/shared/history-version-store'
import { useHistoryViewerStore } from '@/features/shared/history-viewer-store'
import { clearUseMaskRequest, useUseMaskRequestStore } from '@/features/shared/mask-request-store'
import { useMaskEditorStore } from '@/features/tools/mask/mask-editor-store'
import { openToolPanel } from '@/features/tools/open-tool-panel'
import { useToolPanelRequestStore } from '@/features/tools/tool-panel-request'
import { upscaleBody } from '@/features/tools/upscale-action'
import { useToolMode } from '@/features/tools/use-tool-mode'
import { useToolsPillState } from '@/features/tools/use-tools-pill-state'

import { imageItemsFor, savedOutput } from './helpers/image-details-fixture'

const COVER_VERSION = 'version-3'
const VIEWED_VERSION = 'version-2'
const RUN_ID = 'run-1'
const OUTPUT_COUNT = 4

vi.mock('@/features/history/details/use-edit-stack', () => {
  return {
    useEditStack: () => {
      return { stack: null }
    },
  }
})

function multiOutputItem(index: number) {
  const outputs = Array.from({ length: OUTPUT_COUNT }, (_, outputIndex) => {
    return {
      ...savedOutput(),
      id: `output-${String(outputIndex)}`,
      index: outputIndex,
    }
  })

  const items = imageItemsFor({ outputs })
  const item = items[index]

  if (item === undefined) {
    throw new Error(`missing output ${String(index)}`)
  }

  item.source.edits = { count: 3, coverId: COVER_VERSION }

  return item
}

function upscaleSource(): ToolAvailabilityEntry {
  return {
    role: 'upscale',
    engine: 'builtin',
    endpointId: null,
    modelId: 'realesr-x4v3',
    title: 'Upscale',
    kind: 'image',
    maskMax: 0,
    priceUsd: null,
    tier: null,
    installed: true,
    outdated: false,
    minFreeMemoryMb: null,
    sizeBytes: null,
    toolOptions: [],
    restore: null,
    fps: null,
  }
}

function editVersion(id: string): EditVersion {
  return {
    id,
    parentId: null,
    toolId: 'upscale',
    file: `edits/record-1/${id}.png`,
    width: 64,
    height: 64,
    hasAlpha: false,
    label: 'Original',
    createdAt: '2026-01-01T00:00:00.000Z',
    status: 'completed',
  }
}

function view(item: ReturnType<typeof multiOutputItem>): void {
  useHistoryVersionStore.getState().openVersion({
    recordId: item.recordId,
    versionId: VIEWED_VERSION,
  })
}

beforeEach(() => {
  useHistoryVersionStore.getState().clear()
  useHistoryViewerStore.getState().close()
  useMaskEditorStore.getState().close()
  useToolPanelRequestStore.getState().clear()
  clearUseMaskRequest()
})

describe('stage version', () => {
  it('prefers the viewed version over the cover', () => {
    const item = multiOutputItem(0)

    expect(stageVersionIdOf({ item })).toBe(COVER_VERSION)

    view(item)

    expect(stageVersionIdOf({ item })).toBe(VIEWED_VERSION)
  })

  it('keeps the numbered Raw model output as the run source', () => {
    const item = multiOutputItem(0)
    const full = { ...editVersion('version-full'), generationId: 'generation-1', hidden: true }

    useHistoryVersionStore.getState().openVersion({
      recordId: item.recordId,
      versionId: 'version-full',
    })

    expect(stageVersionIdOf({ item, versions: [editVersion(COVER_VERSION), full] })).toBe(
      'version-full',
    )
  })

  it('ignores a viewed version from another record', () => {
    const item = multiOutputItem(0)

    expect(
      stageVersionIdOf({ item, viewed: { recordId: 'other-record', versionId: VIEWED_VERSION } }),
    ).toBe(COVER_VERSION)
  })

  it('falls back to the cover, then the original, when the viewed version is gone', () => {
    const item = multiOutputItem(0)

    view(item)

    const viewed = useHistoryVersionStore.getState().viewed

    expect(stageVersionIdOf({ item, viewed, versions: [editVersion(COVER_VERSION)] })).toBe(
      COVER_VERSION,
    )

    expect(stageVersionIdOf({ item, viewed, versions: [editVersion('version-original')] })).toBe(
      'version-original',
    )
  })

  it('maps a viewed run id through the remembered stack', () => {
    const item = multiOutputItem(0)
    const runVersion = { ...editVersion('version-run'), toolId: RUN_ID }

    rememberEditVersions(item.recordId, [editVersion(COVER_VERSION), runVersion])
    useHistoryVersionStore.getState().openVersion({ recordId: item.recordId, versionId: RUN_ID })

    expect(stageVersionIdOf({ item })).toBe('version-run')
  })

  it('falls back to the cover when the seen run has no version yet', () => {
    const item = multiOutputItem(0)

    rememberEditVersions(item.recordId, [editVersion(COVER_VERSION)])
    useHistoryVersionStore.getState().openVersion({ recordId: item.recordId, versionId: RUN_ID })

    expect(stageVersionIdOf({ item })).toBe(COVER_VERSION)
  })
})

describe.each([0, 1])('output %i of four', (index) => {
  it('passes the viewed version to the Tools pill panel', () => {
    const item = multiOutputItem(index)

    view(item)

    const { result } = renderHook(() => {
      return useToolsPillState({ item, layout: 'panel' })
    })

    expect(result.current.panelProps.versionId).toBe(VIEWED_VERSION)
  })

  it('opens Clean up on the viewed version', () => {
    const item = multiOutputItem(index)

    view(item)

    const { result } = renderHook(() => {
      return useToolMode({ item })
    })

    act(() => {
      result.current.onSelectTool('clean_up')
    })

    expect(useMaskEditorStore.getState().request?.versionId).toBe(VIEWED_VERSION)
  })

  it('queues Mask on the viewed version', () => {
    const item = multiOutputItem(index)

    view(item)

    const { result } = renderHook(() => {
      return useToolMode({ item })
    })

    act(() => {
      result.current.onSelectTool('mask')
    })

    // Mask mode switches the bar first, so the pick rides the shell request.
    expect(useUseMaskRequestStore.getState().request?.versionId).toBe(VIEWED_VERSION)
  })
})

describe.each([0, 1])('output %i of four menus', (index) => {
  it('stages the viewed version from the card menu before opening the panel', async () => {
    const item = multiOutputItem(index)

    view(item)

    const { result } = renderHook(() => {
      return useMenuTools({ item, variant: 'overlay', isOpen: true })
    })

    act(() => {
      result.current.onTool('upscale')
    })

    await new Promise((resolve) => {
      setTimeout(resolve, 0)
    })

    expect(useHistoryVersionStore.getState().viewed?.versionId).toBe(VIEWED_VERSION)
    expect(useHistoryViewerStore.getState().selectedId).toBe(item.id)
  })

  it('stages the viewed version from the versions row menu', () => {
    const item = multiOutputItem(index)

    view(item)

    const { result } = renderHook(() => {
      return useMenuTools({ item, variant: 'panel', isOpen: true })
    })

    act(() => {
      result.current.onTool('upscale')
    })

    expect(useHistoryVersionStore.getState().viewed?.versionId).toBe(VIEWED_VERSION)
  })

  it('sends the viewed version and the shown output in the run body', () => {
    const item = multiOutputItem(index)

    view(item)
    useHistoryViewerStore.getState().openRecord({ id: item.id, kind: 'image' })

    openToolPanel({
      itemId: item.id,
      kind: 'image',
      recordId: item.recordId,
      versionId: stageVersionIdOf({ item }),
      tool: 'upscale',
    })

    const body = upscaleBody({
      item,
      scale: 4,
      modelId: 'realesr-x4v3',
      source: upscaleSource(),
      fromVersionId: stageVersionIdOf({ item }),
    })

    expect(useHistoryVersionStore.getState().viewed?.versionId).toBe(VIEWED_VERSION)
    expect(body.fromVersionId).toBe(VIEWED_VERSION)

    expect(body.source).toEqual({
      recordKind: 'image',
      recordId: item.recordId,
      outputId: `output-${String(index)}`,
    })
  })
})
