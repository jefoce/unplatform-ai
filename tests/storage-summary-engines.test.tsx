// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import type { StorageScan } from '@/core/models/model-types'
import { StorageSummary } from '@/features/settings/StorageSummary'

function scan(overrides: Partial<StorageScan> = {}): StorageScan {
  return {
    models: { files: 0, bytes: 0 },
    edits: { files: 0, bytes: 0 },
    caches: { files: 0, bytes: 0 },
    engines: { files: 2, bytes: 4096 },
    cacheEntries: [],
    unreadableRecords: 0,
    unreadableImages: 0,
    unreadableVideos: 0,
    unreadableTools: 0,
    unreadableUploads: 0,
    unreadableEditStacks: 0,
    ...overrides,
  }
}

afterEach(() => {
  cleanup()
})

describe('storage summary engines', () => {
  it('shows the installed engine pack total as its own cell', () => {
    render(
      <StorageSummary scan={scan()} remote={{ configured: false, mock: false, storedBytes: 0 }} />,
    )

    expect(document.querySelectorAll('[data-storage-cell]').length).toBe(4)
    expect(screen.getByText('Engines')).toBeTruthy()
    expect(screen.getByText('4 KB')).toBeTruthy()
  })
})
