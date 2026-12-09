import { beforeEach, describe, expect, it, vi } from 'vitest'

import { TOOL_APP_CLOSED_REASON, toolCancelledReasonOf } from '@/core/tools/tool-types'
import { ENGINE_TELEMETRY_ENV } from '@/server/tools/onnx/engine-telemetry'
import { logToolStatus } from '@/server/tool-log'

let lines: string[]

beforeEach(() => {
  lines = []

  vi.spyOn(console, 'log').mockImplementation((line: string) => {
    lines.push(line)
  })

  return () => {
    vi.restoreAllMocks()
  }
})

describe('tool run log', () => {
  it('carries the record id on a status line', () => {
    logToolStatus({ id: 'record-1', role: 'upscale', from: 'queued', to: 'running' })

    expect(lines).toHaveLength(1)
    expect(lines[0]).toContain('[tool] record-1 ')
  })

  it('carries the record id on a failure line', () => {
    logToolStatus({
      id: 'record-2',
      role: 'upscale',
      from: 'running',
      to: 'failed',
      error: 'The engine crashed.',
    })

    expect(lines[0]).toContain('[tool] record-2 ')
    expect(lines[0]).toContain('error=The engine crashed.')
  })
})

describe('cancelled reason', () => {
  it('keeps a known abort reason', () => {
    expect(toolCancelledReasonOf(TOOL_APP_CLOSED_REASON)).toBe(TOOL_APP_CLOSED_REASON)
    expect(toolCancelledReasonOf('user')).toBe('user')
  })

  it('falls back to the user reason', () => {
    expect(toolCancelledReasonOf(undefined)).toBe('user')
    expect(toolCancelledReasonOf(new Error('boom'))).toBe('user')
  })
})

describe('engine telemetry', () => {
  it('disables ONNX telemetry in every child process', () => {
    expect(ENGINE_TELEMETRY_ENV).toEqual({ ORT_DISABLE_TELEMETRY: '1' })
  })
})
