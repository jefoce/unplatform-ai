// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ModelPickerTrigger } from '@/features/generator/model/ModelPickerTrigger'
import type { PickerRow } from '@/features/generator/model/picker-groups'
import { VideoToolAction } from '@/features/generator/panel/VideoToolAction'
import { ToolBarControls } from '@/features/image-generator/ToolBarControls'
import { Popover } from '@/ui/Popover'

import { modelDownloadStub } from './helpers/model-download-stub'

vi.mock('@/features/generator/model/ModelPicker', () => {
  return {
    ModelPicker: () => {
      return null
    },
  }
})

vi.mock('@/features/generator/generate/ToolBarOptions', () => {
  return {
    ToolBarOptions: () => {
      return null
    },
  }
})

vi.mock('@/features/generator/generate/use-tool-run-state', () => {
  return {
    useToolRunState: () => {
      return { message: 'Run failed' }
    },
  }
})

const TOOL_ROW: PickerRow = {
  id: 'tool.upscale',
  title: 'Upscale',
  icon: 'sparkles',
  description: '',
  priceText: '',
  resolutionText: null,
  durationText: null,
  hasAudio: false,
  mediaKind: 'video',
  toolKind: 'upscale',
}

afterEach(cleanup)

describe('tool error layout', () => {
  it('keeps the failure indicator inside the panel tool card', () => {
    render(
      <Popover>
        <ModelPickerTrigger
          model={TOOL_ROW}
          title={TOOL_ROW.title}
          quote={null}
          kind="video"
          toolError="Run failed"
        />
      </Popover>,
    )

    const card = document.querySelector('[data-tool-card]')
    const indicator = screen.getByRole('button', { name: '1 errors' })

    expect(card).not.toBeNull()
    expect(card?.contains(indicator)).toBe(true)
  })

  it('puts the bar failure indicator at the end of the tool chip row', () => {
    render(
      <ToolBarControls
        toolKind="upscale"
        sourceSize={null}
        input={null}
        hasAlpha={false}
        download={modelDownloadStub()}
        errorMessage="Run failed"
      />,
    )

    const controls = document.querySelector('[data-image-controls]')
    const indicator = screen.getByRole('button', { name: '1 errors' })

    expect(controls?.contains(indicator)).toBe(true)
  })

  it('keeps the panel Generate action free of the failure indicator', () => {
    const { container } = render(
      <VideoToolAction priceUsd={null} isDisabled={false} onRun={vi.fn()} />,
    )

    expect(container.querySelector('[data-error-indicator]')).toBeNull()
  })
})
