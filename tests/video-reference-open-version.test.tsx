// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { ReferenceItem } from '@/features/generator/references/ReferenceItem'
import { useHistoryVersionStore } from '@/features/shared/history-version-store'
import { useHistoryViewerStore } from '@/features/shared/history-viewer-store'
import { applyOpenRecordAtVersion } from '@/features/shared/open-record-at-version'
import { registerOpenRecordAtVersion } from '@/lib/open-record-at-version'

import { upload } from './helpers/validation-fixtures'

const noop = () => {}

afterEach(() => {
  cleanup()
  useHistoryVersionStore.getState().clear()
  useHistoryViewerStore.getState().close()
})

describe('video reference preview', () => {
  it('opens the source record at the referenced version', () => {
    const linked = upload('video-1', 'video', {
      sourceRecordId: 'record-9',
      refVersionId: 'v3',
    })

    const unregister = registerOpenRecordAtVersion(applyOpenRecordAtVersion)

    const view = render(
      <ReferenceItem
        id={linked.id}
        upload={linked}
        preview={{ previewUploads: [linked], slots: new Map() }}
        onSelectSlot={noop}
        onReplace={() => {
          return true
        }}
        onRemove={noop}
      />,
    )

    const preview = view.container.querySelector<HTMLButtonElement>(
      'button[aria-label^="Preview "]',
    )

    if (preview === null) {
      throw new Error('preview button missing')
    }

    fireEvent.click(preview)
    unregister()

    expect(useHistoryViewerStore.getState().selectedId).toBe('record-9')
    expect(useHistoryViewerStore.getState().selectedKind).toBe('video')

    expect(useHistoryVersionStore.getState().viewed).toEqual({
      recordId: 'record-9',
      versionId: 'v3',
    })
  })
})
