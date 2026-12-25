// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { DEFAULT_VIDEO_PRESET_ID, setRuntimeVideoPresets } from '@/core/presets'
import { mapCustomModel } from '@/core/presets/custom/from-capabilities'
import type { VideoPreset } from '@/core/presets/video/types'
import { UpaiModelListSchema } from '@/core/protocol/upai'
import { CustomEndpointSchema } from '@/core/schemas/custom-endpoint'
import { PanelPrompt } from '@/features/generator/panel/PanelPrompt'
import { NO_PROMPT_PLACEHOLDER, PromptField } from '@/features/generator/prompt/PromptField'
import { useGeneratorStore } from '@/features/generator/store/store'
import type { MaskAreaItem } from '@/features/tools/mask/mask-area-model'
import { MaskAreaControls } from '@/features/tools/mask/MaskAreaControls'

import videoFixture from './fixtures/custom/comfy-videos-models.json'

vi.hoisted(() => {
  if (typeof window !== 'undefined') {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: () => {
        return { matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }
      },
    })
  }
})

afterEach(() => {
  cleanup()
  useGeneratorStore.setState({ presetId: DEFAULT_VIDEO_PRESET_ID })
})

const handleNoop = () => {}

const AREA: MaskAreaItem = {
  id: 'area-1',
  shape: 'rect',
  rect: { x: 0.1, y: 0.1, w: 0.2, h: 0.2 },
  refId: null,
  refVersionId: null,
  prompt: '',
  mask: null,
}

describe('no prompt model', () => {
  it('disables the prompt field with the no prompt placeholder', () => {
    render(<PromptField value="" onChange={handleNoop} onSubmit={handleNoop} isDisabled />)

    const field = screen.getByLabelText('Prompt')

    expect(field.getAttribute('aria-disabled')).toBe('true')
    expect(field.textContent).toBe(NO_PROMPT_PLACEHOLDER)
  })

  it('hides the per area text control', () => {
    const { container } = render(
      <MaskAreaControls
        area={AREA}
        number={1}
        isSelected={false}
        promptMaxChars={0}
        onSetPrompt={handleNoop}
        onOpenOptions={handleNoop}
      />,
    )

    expect(container.querySelector('[data-mask-area-text]')).toBeNull()
  })

  it('keeps the per area text control for a model with a prompt', () => {
    const { container } = render(
      <MaskAreaControls
        area={AREA}
        number={1}
        isSelected={false}
        promptMaxChars={500}
        onSetPrompt={handleNoop}
        onOpenOptions={handleNoop}
      />,
    )

    expect(container.querySelector('[data-mask-area-text]')).not.toBeNull()
  })

  it('disables the video prompt over old draft text for a real no-prompt catalog model', () => {
    const endpoint = CustomEndpointSchema.parse({
      id: '11111111-1111-4111-8111-111111111111',
      kind: 'custom',
      label: 'Test ComfyUI',
      badge: 'CU1',
      baseUrl: 'http://127.0.0.1:8188',
    })

    const models = UpaiModelListSchema.parse(videoFixture).data

    const model = models.find((entry) => {
      return entry.name === 'SeedVR2 Video Upscale'
    })

    if (model === undefined) {
      throw new Error('The video fixture has no no-prompt model')
    }

    const { preset } = mapCustomModel({ endpoint, model })

    if (preset === null || !('duration' in preset)) {
      throw new Error('The no-prompt video model mapped to no video preset')
    }

    const videoPreset: VideoPreset = preset

    setRuntimeVideoPresets([videoPreset])

    useGeneratorStore.setState({
      presetId: DEFAULT_VIDEO_PRESET_ID,
      prompts: { frames: 'old draft prompt', references: '', edit: '', unknown: '' },
      tab: 'frames',
    })

    const { container } = render(
      <PanelPrompt
        value="old draft prompt"
        onChange={handleNoop}
        onSubmit={handleNoop}
        warnings={[]}
        error={undefined}
      />,
    )

    act(() => {
      useGeneratorStore.getState().setPreset(videoPreset.id)
    })

    const field = container.querySelector('[aria-label="Prompt"]')

    expect(field).not.toBeNull()
    expect(field?.getAttribute('aria-disabled')).toBe('true')
    expect(field?.textContent).toBe(NO_PROMPT_PLACEHOLDER)
    expect(container.textContent).not.toContain('old draft prompt')
  })
})
