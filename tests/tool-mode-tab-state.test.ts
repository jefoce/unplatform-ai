// @vitest-environment jsdom
import { isNil } from 'lodash-es'
import { beforeEach, describe, expect, it } from 'vitest'

import type { ToolModeInput } from '@/core/tools/tool-mode-input'
import { toolDefaultInputs } from '@/core/tools/tool-option-specs'
import { useVideoToolModeStore } from '@/features/generator/panel/video-tool-mode-store'
import { useImageToolModeStore } from '@/features/image-generator/image-tool-mode-store'
import { setWorkspaceTab } from '@/features/shared/use-workspace-tab'

const INPUT: ToolModeInput = {
  source: { recordKind: 'image', recordId: 'record-1' },
  title: 'Saved image',
  mediaKind: 'image',
  recordId: 'record-1',
  versionId: null,
}

function upscaleInputs() {
  const inputs = toolDefaultInputs('upscale')

  if (isNil(inputs)) {
    throw new Error('upscale has no default inputs')
  }

  return inputs
}

beforeEach(() => {
  useImageToolModeStore.getState().exit()
  useVideoToolModeStore.getState().exit()
})

describe('tool mode across tab switches', () => {
  it('keeps the image tool chip and options', () => {
    useImageToolModeStore.getState().enter('upscale')
    useImageToolModeStore.getState().setInput(INPUT)
    useImageToolModeStore.getState().setInputs(upscaleInputs())

    setWorkspaceTab('video')
    setWorkspaceTab('image')

    const state = useImageToolModeStore.getState()

    expect(state.toolKind).toBe('upscale')
    expect(state.input).toEqual(INPUT)
    expect(state.inputs).toEqual(upscaleInputs())
  })

  it('keeps the video tool chip and options', () => {
    useVideoToolModeStore.getState().enter('upscale')
    useVideoToolModeStore.getState().setInput(INPUT)
    useVideoToolModeStore.getState().setInputs(upscaleInputs())

    setWorkspaceTab('image')
    setWorkspaceTab('video')

    const state = useVideoToolModeStore.getState()

    expect(state.toolKind).toBe('upscale')
    expect(state.input).toEqual(INPUT)
    expect(state.inputs).toEqual(upscaleInputs())
  })
})
