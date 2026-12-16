// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { noop } from 'lodash-es'
import { afterEach, describe, expect, it } from 'vitest'

import { RESTORE_COLOR_EXISTS_MESSAGE } from '@/core/tools/restore-gate'
import { ModelOptionList } from '@/features/tools/model-option-list'
import { restoreOptionSources } from '@/features/tools/restore-options'

afterEach(cleanup)

describe('restore colorize row', () => {
  it('shows the reason and disables the row on a colour image', () => {
    const sources = restoreOptionSources({
      sources: [],
      models: [],
      media: 'image',
      hasColor: true,
    })

    render(
      <ModelOptionList
        label="Restore engines"
        sources={sources}
        activeKey="builtin::ddcolor-tiny"
        onSelect={noop}
        onDownload={noop}
      />,
    )

    const reason = screen.getByText(RESTORE_COLOR_EXISTS_MESSAGE)
    const row = reason.closest('[role="radio"]')

    expect(row?.getAttribute('aria-disabled')).toBe('true')
  })
})
