// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { EditVersion } from '@/core/schemas/edit-stack'
import { MaskActionBar } from '@/features/tools/mask/mask-action-bar'
import type { MaskEditorState } from '@/features/tools/mask/mask-editor-state'

import { Observer } from './helpers/history'

const VERSIONS: EditVersion[] = [
  {
    id: 'v1',
    parentId: null,
    toolId: 'upload',
    file: 'images/a.png',
    width: 64,
    height: 64,
    hasAlpha: false,
    label: 'Original',
    createdAt: '2026-01-01T00:00:00.000Z',
    status: 'completed',
  },
  {
    id: 'v2',
    parentId: 'v1',
    toolId: 'upscale',
    file: 'edits/a.png',
    width: 64,
    height: 64,
    hasAlpha: false,
    label: 'Upscale 4x',
    createdAt: '2026-01-01T00:00:00.000Z',
    status: 'completed',
  },
]

function makeEditor(versions: EditVersion[]): MaskEditorState {
  return {
    src: '/api/media/uploads/a.png',
    width: 64,
    height: 64,
    mask: null,
    tool: 'brush',
    radius: 16,
    hardness: 0.85,
    growStep: 4,
    featherStep: 3,
    canUndo: false,
    canRedo: false,
    redrawKey: 0,
    isApplying: false,
    canApply: false,
    hasContent: false,
    isPanMode: false,
    canExport: false,
    isLoading: false,
    versions,
    versionId: versions.at(-1)?.id ?? null,
    versionLabel: 'saved output',
    refs: [],
    maskSlots: [],
    activeMaskId: null,
    canAddMask: true,
    canDeleteMask: false,
    isSegmenting: false,
    isSegmentDialogOpen: false,
    segmentDialogModelId: null,
    segmentSources: [],
    segmentSelectedKey: null,
    onSelectSegmentModel: vi.fn(),
    onSegmentDownload: vi.fn(),
    onToolChange: vi.fn(),
    onRadiusChange: vi.fn(),
    onHardnessChange: vi.fn(),
    onOperation: vi.fn(),
    onInvert: vi.fn(),
    onGrow: vi.fn(),
    onShrink: vi.fn(),
    onFeather: vi.fn(),
    onClear: vi.fn(),
    onUndo: vi.fn(),
    onRedo: vi.fn(),
    onStrokeMask: vi.fn(),
    onSelectVersion: vi.fn(),
    onAddMask: vi.fn(),
    onSelectMask: vi.fn(),
    onDeleteMask: vi.fn(),
    onSegmentPoint: vi.fn(),
    onSegmentBox: vi.fn(),
    onApply: vi.fn(),
    onExport: vi.fn(),
    onSegmentDialogOpenChange: vi.fn(),
    onSegmentModelReady: vi.fn(),
    runWith: {
      models: [],
      selected: null,
      isLoading: false,
      canRun: false,
      isRunning: false,
      onSelectModel: vi.fn(),
      onRun: vi.fn(),
    },
  }
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', Observer)
  vi.stubGlobal('IntersectionObserver', Observer)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('mask version strip', () => {
  it('shows the strip when the stack has two or more versions', () => {
    render(<MaskActionBar editor={makeEditor(VERSIONS)} />)

    expect(document.querySelector('[data-mask-version-strip]')).not.toBeNull()
  })

  it('hides the strip for a single version', () => {
    render(<MaskActionBar editor={makeEditor(VERSIONS.slice(0, 1))} />)

    expect(document.querySelector('[data-mask-version-strip]')).toBeNull()
  })
})
