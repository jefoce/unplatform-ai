import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { SourceUses } from '@/core/editor/api'
import { withTimelineNote } from '@/lib/timeline-note'

const mocks = vi.hoisted(() => {
  return { fetchTimelineUses: vi.fn() }
})

vi.mock('@/lib/api/editor', () => {
  return { fetchTimelineUses: mocks.fetchTimelineUses }
})

function uses(projects: string[]): SourceUses {
  return { projects, isComplete: true }
}

const QUERY = { recordIds: ['one'], uploadIds: [] }

beforeEach(() => {
  mocks.fetchTimelineUses.mockReset()
})

describe('timeline note before a delete', () => {
  it('names the projects that lose a clip', async () => {
    mocks.fetchTimelineUses.mockResolvedValue(uses(['Holiday']))

    expect(await withTimelineNote('Delete this?', QUERY)).toBe(
      'Delete this? Used in the timeline project Holiday. The clip there will be missing.',
    )

    mocks.fetchTimelineUses.mockResolvedValue(uses(['A', 'B', 'C', 'D', 'E']))

    expect(await withTimelineNote('Delete this?', QUERY)).toContain('A, B, C and 2 more')
  })

  it('stays out of the way when nothing is used', async () => {
    mocks.fetchTimelineUses.mockResolvedValue(uses([]))
    expect(await withTimelineNote('Delete this?', QUERY)).toBe('Delete this?')
  })

  it('says so when it can not tell, and never blocks the delete', async () => {
    const unknown = 'Delete this? Could not check whether a timeline project uses it.'

    mocks.fetchTimelineUses.mockRejectedValue(new Error('offline'))
    expect(await withTimelineNote('Delete this?', QUERY)).toBe(unknown)

    mocks.fetchTimelineUses.mockResolvedValue({ projects: [], isComplete: false })
    expect(await withTimelineNote('Delete this?', QUERY)).toBe(unknown)

    vi.useFakeTimers()
    mocks.fetchTimelineUses.mockReturnValue(new Promise(() => {}))

    const answer = withTimelineNote('Delete this?', QUERY)

    await vi.runAllTimersAsync()
    vi.useRealTimers()
    expect(await answer).toBe(unknown)
  })
})
