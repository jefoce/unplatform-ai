import { describe, expect, it } from 'vitest'

import type { ToolActivity } from '@/core/tools/tool-activity'
import { isActiveActivity, toolActivityTextOf } from '@/features/tools/tool-activity-store'

function activity(overrides: Partial<ToolActivity>): ToolActivity {
  return { phase: 'idle', updatedAt: 0, ...overrides }
}

describe('tool activity text', () => {
  it('shows a download percent', () => {
    const text = toolActivityTextOf({
      activity: activity({ phase: 'downloading', percent: 34 }),
      label: 'Upscale',
    })

    expect(text).toBe('Downloading 34%')
  })

  it('shows the queue position of a waiting run', () => {
    const text = toolActivityTextOf({
      activity: activity({ phase: 'waiting', position: 2 }),
      label: 'Upscale',
    })

    expect(text).toBe('Waiting · 2nd')
  })

  it('names the running tool with its percent', () => {
    const text = toolActivityTextOf({
      activity: activity({ phase: 'running', percent: 12 }),
      label: 'Upscale',
    })

    expect(text).toBe('Upscale 12%')
  })

  it('falls back to the tool verb without a percent', () => {
    const text = toolActivityTextOf({
      activity: activity({ phase: 'running' }),
      label: 'Upscale',
    })

    expect(text).toBe('Upscale')
  })

  it('falls back to the tool verb when the percent is zero', () => {
    const text = toolActivityTextOf({
      activity: activity({ phase: 'running', percent: 0 }),
      label: 'Clean up',
    })

    expect(text).toBe('Clean up')
  })

  it('marks only downloading, waiting and running as active', () => {
    expect(isActiveActivity(activity({ phase: 'downloading' }))).toBe(true)
    expect(isActiveActivity(activity({ phase: 'waiting' }))).toBe(true)
    expect(isActiveActivity(activity({ phase: 'running' }))).toBe(true)
    expect(isActiveActivity(activity({ phase: 'failed' }))).toBe(false)
    expect(isActiveActivity(activity({ phase: 'idle' }))).toBe(false)
  })
})
