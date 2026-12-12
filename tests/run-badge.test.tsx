// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { RunBadge } from '@/features/history/list/RunBadge'

import { toolRunView } from './helpers/tool-run-view'

const RUN = toolRunView()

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

  it('stays off a failed run', () => {
    const failed = toolRunView({ status: 'failed', overrides: { isFailed: true, isDone: true } })

    render(<RunBadge run={failed} selectedRun={undefined} className="bottom-2 left-2" />)

    expect(screen.queryByText('Upscale')).toBeNull()
  })

  it('stays off a cancelled run', () => {
    const cancelled = toolRunView({
      status: 'cancelled',
      overrides: { isCancelled: true, isFailed: true, isDone: true },
    })

    render(<RunBadge run={cancelled} selectedRun={undefined} className="bottom-2 left-2" />)

    expect(screen.queryByText('Upscale')).toBeNull()
  })

  it('stays off a completed run that found no faces', () => {
    const noFaces = toolRunView({
      status: 'completed',
      overrides: { isDone: true, outcome: 'no-faces' },
    })

    render(<RunBadge run={noFaces} selectedRun={undefined} className="bottom-2 left-2" />)

    expect(screen.queryByText('Upscale')).toBeNull()
  })
})
