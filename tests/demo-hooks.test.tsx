// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ZOOM_DEFAULT } from '@/core/constants'
import { VIDEO_PRESETS } from '@/core/presets'
import { GenerateButton } from '@/features/generator/generate/GenerateButton'
import { ModelCustomRow } from '@/features/generator/model/ModelCustomRow'
import { ModelGenericRow } from '@/features/generator/model/ModelGenericRow'
import { ModelPickerTrigger } from '@/features/generator/model/ModelPickerTrigger'
import { ModelToolRow } from '@/features/generator/model/ModelToolRow'
import { ModelVideoRow } from '@/features/generator/model/ModelVideoRow'
import { toolRow } from '@/features/generator/model/picker-groups'
import { videoPickerModel } from '@/features/generator/model/video-picker-model'
import { HistoryRow } from '@/features/history/list/HistoryRow'
import { HistoryTile } from '@/features/history/list/HistoryTile'
import { JobsTrigger } from '@/features/history/list/JobsTrigger'
import { ImageCountStepper } from '@/features/image-generator/ImageCountStepper'
import { WORKSPACE_TAB_OPTIONS } from '@/features/shared/use-workspace-tab'
import { MaskEditActions } from '@/features/tools/mask/mask-edit-actions'
import type { MaskEditorState } from '@/features/tools/mask/mask-editor-state'
import type { MaskEditTool } from '@/features/tools/mask/mask-editor-types'
import { MaskToolButtons } from '@/features/tools/mask/mask-tool-buttons'
import { ALL_ENABLED_TOOLS, toolMenuItems } from '@/features/tools/tool-menu-items'
import { ToolsMenu } from '@/features/tools/tools-menu'
import { Popover } from '@/ui/Popover'
import { SegmentedControl } from '@/ui/SegmentedControl'

import { handleNoop, item, Observer } from './helpers/history'

const EQUAL = 1

const EDITOR = {
  mode: 'mask',
  tool: 'brush',
  toolAccess: {
    isToolAllowed: () => {
      return true
    },
    resolveTool: (tool: MaskEditTool) => {
      return tool
    },
    canInvert: true,
    canRefine: true,
    defaultDrawingTool: 'brush',
  },
  segmentSources: [],
  segmentSelectedKey: null,
  onSelectSegmentModel: vi.fn(),
  onSegmentDownload: vi.fn(),
  onToolChange: vi.fn(),
} as unknown as MaskEditorState

const PRESET = VIDEO_PRESETS[0]
const VIDEO_MODEL = videoPickerModel(PRESET, null)
const TRIGGER_VIDEO = toolRow('mask', 'video')
const CUSTOM_MODEL = toolRow('mask', 'image')
const GENERIC_MODEL = toolRow('upscale', 'image')
const TOOL_MODEL = toolRow('clean_up', 'image')

beforeEach(() => {
  vi.stubGlobal('IntersectionObserver', Observer)
  vi.stubGlobal('ResizeObserver', Observer)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function countOf(selector: string): number {
  return document.querySelectorAll(selector).length
}

function renderHooks() {
  render(
    <>
      <Popover>
        <ModelPickerTrigger
          kind="video"
          model={TRIGGER_VIDEO}
          title={TRIGGER_VIDEO.title}
          quote={null}
        />
      </Popover>
      <Popover>
        <ModelPickerTrigger
          kind="image"
          model={TOOL_MODEL}
          title={TOOL_MODEL.title}
          quote={null}
          variant="bar"
        />
      </Popover>
      <ModelVideoRow
        model={VIDEO_MODEL}
        preset={PRESET}
        entry={null}
        selected={false}
        onSelect={handleNoop}
      />
      <ModelCustomRow model={CUSTOM_MODEL} entry={null} selected={false} onSelect={handleNoop} />
      <ModelGenericRow model={GENERIC_MODEL} entry={null} selected={false} onSelect={handleNoop} />
      <ModelToolRow model={TOOL_MODEL} entry={null} selected={false} onSelect={handleNoop} />
      <SegmentedControl options={WORKSPACE_TAB_OPTIONS} value="video" onChange={handleNoop} />
      <ImageCountStepper count={2} max={10} onChange={handleNoop} />
      <GenerateButton
        demo={{ kind: 'video' }}
        onGenerate={handleNoop}
        isGenerating={false}
        isPriceLoading={false}
        disabled={false}
        price={null}
      />
      <GenerateButton
        variant="compact"
        demo={{ kind: 'image' }}
        onGenerate={handleNoop}
        isGenerating={false}
        isPriceLoading={false}
        disabled={false}
        price={null}
      />
      <MaskToolButtons editor={EDITOR} />
      <MaskEditActions
        width={1024}
        height={1024}
        label="source.png"
        hint={null}
        error={null}
        isApplying={false}
        canApply
        canExport
        onCancel={handleNoop}
        onApply={handleNoop}
        onExport={handleNoop}
      />
      <ToolsMenu isVideo={false} availability={ALL_ENABLED_TOOLS} onSelect={handleNoop} />
      <HistoryRow item={item('rec-row')} onMeasuredHeight={handleNoop} />
      <HistoryTile item={item('rec-tile')} zoom={ZOOM_DEFAULT} onOpen={handleNoop} mediaWidth={0} />
      <JobsTrigger count={0} hasActive={false} />
    </>,
  )
}

describe('demo hooks', () => {
  it('renders every data-demo hook exactly once per instance', () => {
    renderHooks()

    expect(countOf('[data-demo-model-trigger="video"]')).toBe(EQUAL)
    expect(countOf('[data-demo-model-trigger="image"]')).toBe(EQUAL)
    expect(countOf(`[data-demo-model="${VIDEO_MODEL.id}"]`)).toBe(EQUAL)
    expect(countOf(`[data-demo-model="${CUSTOM_MODEL.id}"]`)).toBe(EQUAL)
    expect(countOf(`[data-demo-model="${GENERIC_MODEL.id}"]`)).toBe(EQUAL)
    expect(countOf(`[data-demo-model="${TOOL_MODEL.id}"]`)).toBe(EQUAL)
    expect(countOf('[data-demo-workspace="video"]')).toBe(EQUAL)
    expect(countOf('[data-demo-workspace="image"]')).toBe(EQUAL)
    expect(countOf('[data-demo-image-count="2"]')).toBe(EQUAL)
    expect(countOf('[data-demo-generate="video"]')).toBe(EQUAL)
    expect(countOf('[data-demo-generate="image"]')).toBe(EQUAL)
    expect(countOf('[data-demo-apply="mask"]')).toBe(EQUAL)
    expect(countOf('[data-demo-record="rec-row"]')).toBe(EQUAL)
    expect(countOf('[data-demo-record="rec-tile"]')).toBe(EQUAL)
    expect(countOf('[data-demo-jobs]')).toBe(EQUAL)
  })

  it('keeps one tool hook per mask tool button and menu entry', () => {
    renderHooks()

    expect(countOf('[data-demo-tool="segment"]')).toBe(EQUAL)
    expect(countOf('[data-demo-tool="brush"]')).toBe(EQUAL)
    expect(countOf('[data-demo-tool="circle"]')).toBe(EQUAL)
    expect(countOf('[data-demo-tool="rectangle"]')).toBe(EQUAL)
    expect(countOf('[data-demo-tool="erase"]')).toBe(EQUAL)
    expect(countOf('[data-demo-tool="hand"]')).toBe(EQUAL)

    for (const entry of toolMenuItems({ isVideo: false })) {
      expect(countOf(`[data-demo-tool="${entry.kind}"]`)).toBe(EQUAL)
    }
  })
})
