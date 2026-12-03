import { describe, expect, it } from 'vitest'

import type { ToolRecord } from '@/core/schemas/tool-record'
import { barRunText } from '@/features/generator/generate/use-tool-run-state'

import { makeTool } from './helpers/tools-fixture'

function textOf(overrides: Partial<ToolRecord>): string {
  return barRunText({
    entry: { record: makeTool(overrides), error: null, isDone: false },
    label: 'Upscale',
  })
}

describe('bar run text', () => {
  it('shows the percent while the engine reports real progress', () => {
    expect(textOf({ status: 'running', progress: 40 })).toBe('Upscale 40%')
  })

  it('drops the percent while a run is saving', () => {
    expect(textOf({ status: 'saving', progress: 100 })).toBe('Upscale')
  })

  it('drops the percent while a run is queued', () => {
    expect(textOf({ status: 'queued', progress: 0 })).toBe('Upscale')
  })

  it('names what a waiting run waits for', () => {
    expect(textOf({ status: 'waiting', waitingFor: 'comfyui_busy' })).toBe('Waiting · comfyui_busy')
  })

  it('stays the label without a percent', () => {
    expect(textOf({ status: 'running' })).toBe('Upscale')
  })
})
