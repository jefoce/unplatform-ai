// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { setToolActivity, useToolActivityStore } from '@/features/tools/tool-activity-store'
import { useToolModelDownload } from '@/features/tools/use-tool-model-download'

vi.mock('swr', () => {
  return {
    default: () => {
      return { data: { mockTools: true } }
    },
  }
})

vi.mock('@/features/models/use-model-download', () => {
  return {
    useModelDownload: () => {
      return { models: [], start: vi.fn(), cancel: vi.fn() }
    },
  }
})

function Probe() {
  useToolModelDownload({ owner: { toolKind: 'upscale', recordId: 'record-1' } })

  return <div>probe</div>
}

afterEach(() => {
  cleanup()
  useToolActivityStore.setState({ byKey: {} })
})

describe('tool model download activity', () => {
  it('keeps failed run activity when the panel rerenders', () => {
    const { rerender } = render(<Probe />)

    act(() => {
      setToolActivity({
        toolKind: 'upscale',
        recordId: 'record-1',
        activity: { phase: 'failed', message: 'The tool run failed', updatedAt: 0 },
      })
    })

    rerender(<Probe />)

    expect(useToolActivityStore.getState().byKey['upscale:record-1']?.phase).toBe('failed')
  })
})
