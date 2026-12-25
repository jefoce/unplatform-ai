import { describe, expect, it } from 'vitest'

import { withToolInputs } from '@/core/tools/normalize-tool-inputs'
import type { ToolModeInput } from '@/core/tools/tool-mode-input'
import { toolDefaultInputs } from '@/core/tools/tool-option-specs'
import { pickerGroups, toolKindOfId, toolRows } from '@/features/generator/model/picker-groups'
import { useImageToolModeStore } from '@/features/image-generator/image-tool-mode-store'
import { uploadDisplayOf } from '@/features/media-picker/tool-input/tool-input-display-values'
import { sourceBinding, toolBarRunBody } from '@/features/shared/tool-bar-body'
import { withToolEngine } from '@/features/shared/tool-engines'

import { TOOL_INPUT_STACK } from './helpers/tool-input-stack'

function toolInput(recordId: string): ToolModeInput {
  return {
    source: { recordKind: 'image', recordId },
    title: 'Saved image',
    mediaKind: 'image',
    recordId,
    versionId: null,
  }
}

describe('tool picker rows', () => {
  it('lists the image tools in catalog order', () => {
    const kinds = toolRows('image').map((row) => {
      return row.toolKind
    })

    // Mask edit has its own entry point, so the prompt bar list leaves it out.
    expect(kinds).toEqual([
      'upscale',
      'remove_background',
      'clean_up',
      'restore',
      'blur_background',
      'depth_map',
      'grade',
    ])
  })

  it('lists the video tools in catalog order', () => {
    const kinds = toolRows('video').map((row) => {
      return row.toolKind
    })

    expect(kinds).toEqual([
      'upscale',
      'remove_background',
      'restore',
      'smooth_motion',
      'depth_map',
      'grade',
    ])
  })

  it('reads a tool kind from a row id and ignores model ids', () => {
    expect(toolKindOfId('tool:upscale')).toBe('upscale')
    expect(toolKindOfId('openai/gpt-image-1')).toBeNull()
  })

  it('closes the picker with a Tools group only when asked', () => {
    const withTools = pickerGroups({ models: [], entries: [], kind: 'image', hasTools: true })
    const withoutTools = pickerGroups({ models: [], entries: [], kind: 'image' })

    expect(withTools.at(0)?.title).toBe('Tools')

    expect(
      withoutTools.some((group) => {
        return group.kind === 'tools'
      }),
    ).toBe(false)
  })
})

describe('tool bar run body', () => {
  it('defaults image tool inputs and leaves editor tools empty', () => {
    expect(toolDefaultInputs('upscale')).toEqual({ scale: 2 })
    expect(toolDefaultInputs('depth_map')).toEqual({ invert: false, detail: 'standard' })
    expect(toolDefaultInputs('clean_up')).toBeNull()
    expect(toolDefaultInputs('mask')).toBeNull()
  })

  it('appends a record input as a version and records the tool origin', () => {
    const body = toolBarRunBody({
      kind: 'upscale',
      media: 'image',
      source: { recordKind: 'image', recordId: 'record-1' },
      fromVersionId: null,
      inputs: { scale: 2 },
      engine: 'builtin',
    })

    expect(body.role).toBe('upscale')
    expect(body.destination).toBe('version')
    expect(body.origin).toEqual({ kind: 'tool', tool: 'upscale', options: {} })
    expect(body.fromVersionId).toBeNull()
  })

  it('keeps an upload input as a new item', () => {
    const body = toolBarRunBody({
      kind: 'upscale',
      media: 'image',
      source: { uploadId: 'upload-1' },
      fromVersionId: null,
      inputs: { scale: 2 },
      engine: 'builtin',
    })

    expect(body.destination).toBe('new-item')
  })

  it('carries the picked reference version into the run', () => {
    const body = toolBarRunBody({
      kind: 'upscale',
      media: 'image',
      source: { recordKind: 'image', recordId: 'record-1' },
      fromVersionId: 'version-2',
      inputs: { scale: 2 },
      engine: 'builtin',
    })

    expect(body.fromVersionId).toBe('version-2')
  })

  it('carries tool options into the run body', () => {
    const body = toolBarRunBody({
      kind: 'upscale',
      media: 'image',
      source: { recordKind: 'image', recordId: 'record-1' },
      fromVersionId: null,
      inputs: { scale: 4 },
      engine: 'custom',
      toolOptions: { 'upscale.scale': 'x4' },
    })

    expect(body.toolOptions).toEqual({ 'upscale.scale': 'x4' })
  })

  it('uses the video role for a video source', () => {
    const body = toolBarRunBody({
      kind: 'upscale',
      media: 'video',
      source: { recordKind: 'video', recordId: 'record-2' },
      fromVersionId: null,
      inputs: { scale: 2 },
      engine: 'builtin',
    })

    expect(body.role).toBe('upscale_video')
  })
})

describe('tool mode state', () => {
  it('keeps the prompt and the input across a tool switch', () => {
    useImageToolModeStore.getState().enter('upscale')
    useImageToolModeStore.getState().setInput(toolInput('record-1'))

    expect(useImageToolModeStore.getState().toolKind).toBe('upscale')
    expect(useImageToolModeStore.getState().input?.recordId).toBe('record-1')

    useImageToolModeStore.getState().enter('restore')

    expect(useImageToolModeStore.getState().toolKind).toBe('restore')
    expect(useImageToolModeStore.getState().input?.recordId).toBe('record-1')

    useImageToolModeStore.getState().exit()

    expect(useImageToolModeStore.getState().toolKind).toBeNull()
    expect(useImageToolModeStore.getState().input).toBeNull()
  })

  it('resets the options of a tool every time it is entered', () => {
    useImageToolModeStore.getState().enter('upscale')
    useImageToolModeStore.getState().setInputs({ scale: 4 })

    useImageToolModeStore.getState().enter('restore')
    useImageToolModeStore.getState().setInputs({ kind: 'denoise' })

    useImageToolModeStore.getState().enter('upscale')
    expect(useImageToolModeStore.getState().inputs).toEqual({ scale: 2 })

    useImageToolModeStore.getState().enter('restore')
    expect(useImageToolModeStore.getState().inputs).toEqual({ kind: 'faces' })
  })

  it('remembers one engine per tool and keeps the others', () => {
    const first = withToolEngine({ map: {}, tool: 'upscale', engine: 'custom' })
    const second = withToolEngine({ map: first, tool: 'restore', engine: 'builtin' })

    expect(second).toEqual({ upscale: 'custom', restore: 'builtin' })
  })
})

describe('tool bar options', () => {
  it('patches one parameter and drops keys the tool does not take', () => {
    expect(withToolInputs({ scale: 2 }, { scale: 4 })).toEqual({ scale: 4 })
    expect(withToolInputs({ scale: 2 }, { scale: 4, kind: 'faces' })).toEqual({ scale: 4 })
    expect(withToolInputs({ scale: 2 }, { maskId: 'mask-1', engine: 'fast' })).toEqual({ scale: 2 })
  })

  it('patches blur focus that the stored inputs lack and removes it again', () => {
    const withFocus = withToolInputs({ strength: 50 }, { focus: 30 })

    expect(withFocus).toEqual({ strength: 50, focus: 30 })
    expect(withToolInputs(withFocus, { focus: undefined })).toEqual({ strength: 50 })
  })

  it('keeps a mask key off an upscale inputs patch', () => {
    expect(withToolInputs({ scale: 2 }, { maskId: 'mask-1' })).toEqual({ scale: 2 })
  })

  it('binds a custom source and leaves a builtin source alone', () => {
    const custom = {
      role: 'upscale' as const,
      engine: 'custom' as const,
      provider: null,
      endpointId: 'endpoint-1',
      modelId: 'model-1',
      title: 'Custom',
      kind: 'image' as const,
      maskMax: 1,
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

    expect(sourceBinding(custom)).toEqual({
      provider: 'custom',
      endpointId: 'endpoint-1',
      modelId: 'model-1',
      pricing: { mode: 'model', usd: 0 },
    })

    expect(sourceBinding({ ...custom, engine: 'builtin' })).toBeUndefined()
    expect(sourceBinding(null)).toBeUndefined()
  })
})

describe('tool input display', () => {
  it('names an upload by its readable media kind, never its file name', () => {
    const display = uploadDisplayOf({
      input: {
        source: { uploadId: 'upload-1' },
        title: 'Saved image',
        mediaKind: 'image',
        recordId: null,
        versionId: null,
      },
      source: { uploadId: 'upload-1' },
      stack: null,
      upload: null,
    })

    expect(display.title).toBe('Saved image')
    expect(display.imageItem).toBeNull()
  })

  it('reports the version of an upload cut from a record', () => {
    const display = uploadDisplayOf({
      input: {
        source: { uploadId: 'upload-1' },
        title: 'Saved image',
        mediaKind: 'image',
        recordId: 'record-1',
        versionId: 'v2',
      },
      source: { uploadId: 'upload-1' },
      stack: TOOL_INPUT_STACK,
      upload: null,
    })

    expect(display.versionCount).toBe(2)
    expect(display.versionNumber).toBe(2)
  })
})
