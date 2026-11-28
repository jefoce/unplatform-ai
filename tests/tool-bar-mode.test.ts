import { describe, expect, it } from 'vitest'

import { defaultToolInputs, toolBarRunBody } from '@/features/generator/generate/tool-bar-body'
import { pickerGroups, toolKindOfId, toolRows } from '@/features/generator/model/picker-groups'
import { withToolEngine } from '@/features/image-generator/tool-engines'
import { type ToolModeInput, useToolModeStore } from '@/features/image-generator/tool-mode-store'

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
  it('lists the image tools in catalog order without Mask', () => {
    const kinds = toolRows('image').map((row) => {
      return row.toolKind
    })

    expect(kinds).toEqual([
      'upscale',
      'remove_background',
      'clean_up',
      'restore',
      'blur_background',
    ])
  })

  it('lists the video tools in catalog order', () => {
    const kinds = toolRows('video').map((row) => {
      return row.toolKind
    })

    expect(kinds).toEqual(['upscale', 'remove_background', 'smooth_motion'])
  })

  it('reads a tool kind from a row id and ignores model ids', () => {
    expect(toolKindOfId('tool:upscale')).toBe('upscale')
    expect(toolKindOfId('openai/gpt-image-1')).toBeNull()
  })

  it('closes the picker with a Tools group only when asked', () => {
    const withTools = pickerGroups({ models: [], entries: [], kind: 'image', hasTools: true })
    const withoutTools = pickerGroups({ models: [], entries: [], kind: 'image' })

    expect(withTools.at(-1)?.title).toBe('Tools')

    expect(
      withoutTools.some((group) => {
        return group.kind === 'tools'
      }),
    ).toBe(false)
  })
})

describe('tool bar run body', () => {
  it('defaults image tool inputs and leaves editor tools empty', () => {
    expect(defaultToolInputs('upscale')).toEqual({ scale: 2 })
    expect(defaultToolInputs('clean_up')).toBeNull()
    expect(defaultToolInputs('mask')).toBeNull()
  })

  it('targets a new item and records the tool origin', () => {
    const body = toolBarRunBody({
      kind: 'upscale',
      media: 'image',
      source: { recordKind: 'image', recordId: 'record-1' },
      fromVersionId: null,
      inputs: { scale: 2 },
      engine: 'builtin',
    })

    expect(body.role).toBe('upscale')
    expect(body.destination).toBe('new-item')
    expect(body.origin).toEqual({ kind: 'tool', tool: 'upscale', options: {} })
    expect(body.fromVersionId).toBeNull()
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
  it('keeps the prompt out of the mode and drops the input on switch', () => {
    useToolModeStore.getState().enter('upscale')
    useToolModeStore.getState().setInput(toolInput('record-1'))

    expect(useToolModeStore.getState().toolKind).toBe('upscale')
    expect(useToolModeStore.getState().input?.recordId).toBe('record-1')

    useToolModeStore.getState().enter('restore')

    expect(useToolModeStore.getState().toolKind).toBe('restore')
    expect(useToolModeStore.getState().input).toBeNull()

    useToolModeStore.getState().exit()

    expect(useToolModeStore.getState().toolKind).toBeNull()
    expect(useToolModeStore.getState().input).toBeNull()
  })

  it('remembers one engine per tool and keeps the others', () => {
    const first = withToolEngine({ map: {}, tool: 'upscale', engine: 'custom' })
    const second = withToolEngine({ map: first, tool: 'restore', engine: 'builtin' })

    expect(second).toEqual({ upscale: 'custom', restore: 'builtin' })
  })
})
