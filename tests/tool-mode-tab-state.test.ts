import { beforeEach, describe, expect, it } from 'vitest'

import { defaultToolInputs } from '@/features/generator/generate/tool-bar-body'
import { useVideoToolModeStore } from '@/features/generator/panel/video-tool-mode-store'
import { useGeneratorStore } from '@/features/generator/store/store'
import { type ToolModeInput, useToolModeStore } from '@/features/image-generator/tool-mode-store'

const INPUT: ToolModeInput = {
  source: { recordKind: 'image', recordId: 'record-1' },
  title: 'Saved image',
  mediaKind: 'image',
  recordId: 'record-1',
  versionId: null,
}

beforeEach(() => {
  useToolModeStore.getState().exit()
  useVideoToolModeStore.getState().exit()
})

describe('tool mode across tab switches', () => {
  it('keeps the image tool chip and options', () => {
    useToolModeStore.getState().enter('upscale')
    useToolModeStore.getState().setInput(INPUT)
    useToolModeStore.getState().setInputs(defaultToolInputs('upscale'))

    useGeneratorStore.setState({ tab: 'video' })
    useGeneratorStore.setState({ tab: 'image' })

    const state = useToolModeStore.getState()

    expect(state.toolKind).toBe('upscale')
    expect(state.input).toEqual(INPUT)
    expect(state.inputs).toEqual(defaultToolInputs('upscale'))
  })

  it('keeps the video tool chip and options', () => {
    useVideoToolModeStore.getState().enter('upscale_video')
    useVideoToolModeStore.getState().setInput(INPUT)
    useVideoToolModeStore.getState().setInputs(defaultToolInputs('upscale_video'))

    useGeneratorStore.setState({ tab: 'image' })
    useGeneratorStore.setState({ tab: 'video' })

    const state = useVideoToolModeStore.getState()

    expect(state.toolKind).toBe('upscale_video')
    expect(state.input).toEqual(INPUT)
    expect(state.inputs).toEqual(defaultToolInputs('upscale_video'))
  })
})
