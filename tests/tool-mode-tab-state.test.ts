// @vitest-environment jsdom
import { isNil } from 'lodash-es'
import { beforeEach, describe, expect, it } from 'vitest'

import type { ToolModeInput } from '@/core/tools/tool-mode-input'
import { useVideoToolModeStore } from '@/features/generator/panel/video-tool-mode-store'
import { defaultToolInputs } from '@/features/shared/tool-bar-body'
import { useToolModeStore } from '@/features/shared/tool-mode-store'
import { setWorkspaceTab } from '@/features/shared/use-workspace-tab'

const INPUT: ToolModeInput = {
  source: { recordKind: 'image', recordId: 'record-1' },
  title: 'Saved image',
  mediaKind: 'image',
  recordId: 'record-1',
  versionId: null,
}

function upscaleInputs() {
  const inputs = defaultToolInputs('upscale')

  if (isNil(inputs)) {
    throw new Error('upscale has no default inputs')
  }

  return inputs
}

beforeEach(() => {
  useToolModeStore.getState().exit()
  useVideoToolModeStore.getState().exit()
})

describe('tool mode across tab switches', () => {
  it('keeps the image tool chip and options', () => {
    useToolModeStore.getState().enter('upscale')
    useToolModeStore.getState().setInput(INPUT)
    useToolModeStore.getState().setInputs(upscaleInputs())

    setWorkspaceTab('video')
    setWorkspaceTab('image')

    const state = useToolModeStore.getState()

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
