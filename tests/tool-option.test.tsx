// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { UpaiModelListSchema } from '@/core/protocol/upai'
import { PanelToolOption } from '@/features/tools/panel-tool-option'
import { defaultOptionValues } from '@/features/tools/panels/tool-options'

import modelsFixture from '../docs/protocol/upai-1/fixtures/models-tool-options.json'
import { required } from './helpers/required'

afterEach(() => {
  cleanup()
})

class ResizeObserverStub {
  observe() {}

  unobserve() {}

  disconnect() {}
}

vi.stubGlobal('ResizeObserver', ResizeObserverStub)

function strengthOption() {
  const list = UpaiModelListSchema.parse(modelsFixture)

  const model = required(
    list.data.find((candidate) => {
      return candidate.id === 'restore-photo'
    }),
    'restore-photo model',
  )

  const options = model.capabilities.tool_options ?? []

  const option = required(
    options.find((candidate) => {
      return candidate.name === 'blur_background.strength'
    }),
    'strength option',
  )

  return { option, options }
}

describe('tool option slider', () => {
  it('seeds a numeric string default as a number', () => {
    const { options } = strengthOption()
    const values = defaultOptionValues(options)

    expect(values['blur_background.strength']).toBe(40)
  })

  it('shows the numeric string default instead of the minimum', () => {
    const { option, options } = strengthOption()
    const values = defaultOptionValues(options)

    render(
      <PanelToolOption
        option={option}
        value={values['blur_background.strength'] ?? null}
        onChange={vi.fn()}
      />,
    )

    expect(screen.getByText('40')).toBeDefined()
  })
})
