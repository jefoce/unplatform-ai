import { beforeEach, describe, expect, it, vi } from 'vitest'

import { TOOL_APP_CLOSED_REASON, toolCancelledReasonOf } from '@/core/tools/tool-types'
import { clientErrorLog, redactLogText } from '@/server/log-format'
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

describe('client error log', () => {
  it('redacts tokens and prompts from every logged field', () => {
    const logged = clientErrorLog({
      message: 'prompt=a secret scene token=abc123',
      stack: 'Authorization: Bearer sk-live-12345678',
      url: 'http://127.0.0.1:3000/?tab=image&token=deadbeef&prompt=hidden',
    })

    const text = JSON.stringify(logged)

    expect(text).not.toContain('secret scene')
    expect(text).not.toContain('abc123')
    expect(text).not.toContain('sk-live-12345678')
    expect(text).not.toContain('deadbeef')
    expect(text).not.toContain('hidden')
    expect(logged.url).toContain('tab=image')
  })

  it('ignores prompt, key, token and cookie fields', () => {
    const input = {
      message: 'boom',
      url: '/?tab=image',
      prompt: 'a hidden prompt',
      key: 'sk-key',
      token: 'tok',
      cookie: 'session=cookie',
    }

    const logged = clientErrorLog(input)

    expect(Object.keys(logged).sort()).toEqual(['message', 'url'])
    expect(JSON.stringify(logged)).not.toContain('hidden prompt')
  })

  it('leaves ordinary text alone', () => {
    expect(redactLogText('The engine crashed.')).toBe('The engine crashed.')
  })
})
