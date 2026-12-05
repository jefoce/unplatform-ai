// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { EditBadge } from '../src/features/history/list/EditBadge'

afterEach(() => {
  cleanup()
})

describe('edit badge', () => {
  it('is hidden with a single version', () => {
    render(<EditBadge count={1} />)

    expect(screen.queryByLabelText('1 versions')).toBeNull()
  })

  it('shows the count from two versions', () => {
    render(<EditBadge count={2} />)

    expect(screen.getByLabelText('2 versions')).toBeTruthy()
  })

  it('shows the updated count with three versions', () => {
    render(<EditBadge count={3} />)

    expect(screen.getByText('3')).toBeTruthy()
    expect(screen.getByLabelText('3 versions')).toBeTruthy()
  })
})
