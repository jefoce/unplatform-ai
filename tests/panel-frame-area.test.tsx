// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { SWRConfig } from 'swr'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { GeneratorPanel } from '@/features/generator/panel/GeneratorPanel'
import { useGeneratorStore } from '@/features/generator/store/store'

const mocks = vi.hoisted(() => {
  const provider = {
    isEndpointChecking: false,
    isKeyMissing: true,
    isReady: false,
    reason: 'Add your OpenRouter key in Settings.',
  }

  return {
    fetchEstimate: vi.fn(),
    useModelEntry: vi.fn(),
    frameSlots: vi.fn(() => {
      return null
    }),
    referencesBox: vi.fn(() => {
      return null
    }),
    draft: {
      validation: { ok: false, errors: ['Prompt is required'], warnings: [] },
      settingsValidation: { ok: false, errors: ['Prompt is required'], warnings: [] },
      isKeyMissing: true,
      isSecretsFailed: false,
      provider,
      prompt: '',
      setPrompt: vi.fn(),
      entry: null,
      providerError: null,
      referenceError: null,
      settingsError: null,
      promptError: null,
      framesError: null,
      referencesError: null,
      mentionsError: null,
      limitError: null,
    },
  }
})

vi.mock('@/lib/api/catalog', () => {
  return { useModelEntry: mocks.useModelEntry }
})

vi.mock('@/lib/api/generations', () => {
  return { fetchEstimate: mocks.fetchEstimate }
})

vi.mock('@/features/generator/panel/use-panel-draft', () => {
  return {
    usePanelDraft: () => {
      return mocks.draft
    },
  }
})

vi.mock('@/lib/use-uploads-refresh', () => {
  return {
    useUploadsRefresh: () => {
      return false
    },
  }
})

vi.mock('@/features/generator/generate/use-generate', () => {
  return {
    useGenerate: () => {
      return { generate: vi.fn(), isGenerating: false, error: null }
    },
  }
})

vi.mock('@/features/generator/prompt/PromptField', () => {
  return {
    PromptField: () => {
      return null
    },
    VIDEO_FRAMES_PROMPT_PLACEHOLDER: 'Describe your video..',
    VIDEO_PROMPT_PLACEHOLDER: 'Describe your video: @Image 1, @Video 1, @Audio 1..',
  }
})

vi.mock('@/features/generator/panel/ModeTabs', () => {
  return {
    ModeTabs: () => {
      return null
    },
  }
})

vi.mock('@/features/generator/panel/SettingsRow', () => {
  return {
    SettingsRow: () => {
      return null
    },
  }
})

vi.mock('@/features/generator/model/ModelPicker', () => {
  return {
    ModelPicker: () => {
      return null
    },
  }
})

vi.mock('@/features/generator/frames/FrameSlots', () => {
  return {
    FrameSlots: mocks.frameSlots,
  }
})

vi.mock('@/features/generator/references/ReferencesBox', () => {
  return {
    ReferencesBox: mocks.referencesBox,
  }
})

const createCache = () => {
  return new Map()
}

beforeEach(() => {
  mocks.useModelEntry.mockReset()
  mocks.fetchEstimate.mockReset()
  mocks.frameSlots.mockClear()
  mocks.referencesBox.mockClear()

  useGeneratorStore.setState({
    presetId: 'muse-video-2',
    tab: 'frames',
    frames: { start: null, end: null },
    references: [],
  })
})

afterEach(cleanup)

function renderPanel() {
  return render(
    <SWRConfig value={{ provider: createCache }}>
      <GeneratorPanel />
    </SWRConfig>,
  )
}

describe('generator panel frame area', () => {
  it('omits the frame area wrapper when Muse Video 2 has no frames', () => {
    const view = renderPanel()

    expect(view.container.querySelector('.h-36')).toBeNull()
    expect(view.container.querySelector('[data-frame-area]')).toBeNull()
    expect(mocks.frameSlots).not.toHaveBeenCalled()
  })

  it('renders the frame area for FLUX and Hailuo presets with frames', () => {
    for (const presetId of ['flux-3-1-video', 'minimax-h3']) {
      mocks.frameSlots.mockClear()
      useGeneratorStore.setState({ presetId, tab: 'frames' })

      const view = renderPanel()

      expect(view.container.querySelector('[data-frame-area]')).not.toBeNull()
      expect(mocks.frameSlots).toHaveBeenCalledTimes(1)

      view.unmount()
    }
  })

  it('keeps the references area on the references tab for Muse Video 2', () => {
    useGeneratorStore.setState({ presetId: 'muse-video-2', tab: 'references' })

    const view = renderPanel()

    expect(mocks.referencesBox).toHaveBeenCalledTimes(1)
    expect(view.container.querySelector('[data-frame-area]')).toBeNull()
    expect(mocks.frameSlots).not.toHaveBeenCalled()
  })
})
