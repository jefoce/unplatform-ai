// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { RunBadge } from '@/features/history/list/RunBadge'
import type { ToolRunView } from '@/features/tools/tool-run-status'

const RUN: ToolRunView = {
  id: 'run-one',
  recordId: 'record-one',
  itemId: 'item-one',
  kind: 'upscale',
  label: 'Upscale',
  status: 'running',
  progress: null,
  waitingFor: null,
  error: null,
  outcome: null,
  isDone: false,
  isFailed: false,
  isCancelled: false,
  isWaiting: false,
  isInterrupted: false,
  canCancel: true,
}

afterEach(() => {
  cleanup()
})

describe('run badge', () => {
  it('marks a running card while another version is selected', () => {
    render(<RunBadge run={RUN} selectedRun={undefined} className="bottom-2 left-2" />)

    expect(screen.getByText('Upscale')).toBeTruthy()
  })

  it('stays off the media while the run is selected', () => {
    render(<RunBadge run={RUN} selectedRun={RUN} className="bottom-2 left-2" />)

    expect(screen.queryByText('Upscale')).toBeNull()
  })

  it('stays off a card without a run', () => {
    render(<RunBadge run={undefined} selectedRun={undefined} className="bottom-2 left-2" />)

    expect(screen.queryByText('Upscale')).toBeNull()
  })
})
