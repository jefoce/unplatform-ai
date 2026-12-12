// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { noop } from 'lodash-es'
import { SWRConfig } from 'swr'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { RESTORE_KINDS } from '@/core/tools/restore'
import { RESTORE_COLOR_EXISTS_MESSAGE } from '@/core/tools/restore-gate'
import { RestoreRows } from '@/features/tools/restore-rows'

vi.mock('@/lib/api/models', () => {
  return {
    listBuiltinModels: vi.fn(async () => {
      return []
    }),
  }
})

afterEach(cleanup)

describe('restore colorize row', () => {
  it('shows the reason and disables the row on a colour image', () => {
    render(
      <SWRConfig
        value={{
          provider: () => {
            return new Map()
          },
        }}
      >
        <RestoreRows
          kinds={RESTORE_KINDS}
          selectedKind="colorize"
          hasCustomSelection={false}
          hasColor
          isDownloading={false}
          onSelect={noop}
          onDownload={noop}
        />
      </SWRConfig>,
    )

    const reason = screen.getByText(RESTORE_COLOR_EXISTS_MESSAGE)
    const row = reason.closest('[role="radio"]')

    expect(row?.getAttribute('aria-disabled')).toBe('true')
  })
})
