// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { RunWith } from '@/features/tools/mask/run-with'
import { maskRunModels, type RunWithState } from '@/features/tools/mask/use-run-with'

function toolEntry(overrides: Partial<ToolAvailabilityEntry>): ToolAvailabilityEntry {
  return {
    role: 'inpaint',
    engine: 'custom',
    provider: 'custom',
    endpointId: 'endpoint-1',
    modelId: 'model-1',
    title: 'Mock Inpaint',
    kind: 'image',
    maskMax: 1,
    tier: null,
    installed: true,
    minFreeMemoryMb: null,
    sizeBytes: null,
    ...overrides,
  }
}

function runState(overrides: Partial<RunWithState>): RunWithState {
  return {
    models: [],
    selected: null,
    prompt: '',
    isLoading: false,
    canRun: false,
    isRunning: false,
    onPromptChange: vi.fn(),
    onSelectModel: vi.fn(),
    onRun: vi.fn(),
    ...overrides,
  }
}

afterEach(cleanup)

describe('run with models', () => {
  it('keeps only custom image tools that declare masks', () => {
    const models = maskRunModels([
      toolEntry({}),
      toolEntry({ modelId: 'plain', maskMax: 0 }),
      toolEntry({ modelId: 'builtin', engine: 'builtin' }),
      toolEntry({ modelId: 'video', kind: 'video' }),
    ])

    expect(
      models.map((model) => {
        return model.modelId
      }),
    ).toEqual(['model-1'])
  })

  it('shows the empty workflow line when no model accepts masks', () => {
    render(<RunWith {...runState({})} />)

    expect(
      screen.getByText('No ComfyUI model accepts masks. Add UPAI Mask to a workflow.'),
    ).toBeTruthy()
  })
})

describe('run with form', () => {
  it('runs the selected model with the prompt field', () => {
    const onRun = vi.fn()
    const onPromptChange = vi.fn()
    const model = toolEntry({})

    render(
      <RunWith
        {...runState({
          models: [model],
          selected: model,
          canRun: true,
          onRun,
          onPromptChange,
        })}
      />,
    )

    fireEvent.change(screen.getByLabelText('Mask run prompt'), { target: { value: 'blue scarf' } })
    fireEvent.click(screen.getByRole('button', { name: 'Run' }))

    expect(onPromptChange).toHaveBeenCalledWith('blue scarf')
    expect(onRun).toHaveBeenCalledOnce()
  })
})
