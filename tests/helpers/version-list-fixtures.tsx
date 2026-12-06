import { render } from '@testing-library/react'
import { SWRConfig } from 'swr'

import type { RecordKind } from '../../src/core/feed/grid-item'
import type { EditStack, EditVersion } from '../../src/core/schemas/edit-stack'
import { VersionList } from '../../src/features/history/details/VersionList'

export const ROOT_ID = '11111111-1111-4111-8111-111111111111'
export const SECOND_ID = '22222222-2222-4222-8222-222222222222'
export const THIRD_ID = '33333333-3333-4333-8333-333333333333'
export const FOURTH_ID = '44444444-4444-4444-8444-444444444444'
export const FAILED_ID = '55555555-5555-4555-8555-555555555555'

interface VersionParams {
  id: string
  parentId: string | null
  label: string
  status?: EditVersion['status']
  width?: number
  height?: number
  durationSec?: number
  epUsed?: string
}

export function version(params: VersionParams): EditVersion {
  const { id, parentId, label, status = 'completed', width = 64, height = 64, durationSec } = params
  const { epUsed } = params

  return {
    id,
    parentId,
    toolId: 'upscale',
    file: `edits/record-1/${id}.png`,
    width,
    height,
    hasAlpha: false,
    label,
    createdAt: '2026-01-01T00:00:00.000Z',
    status,
    durationSec,
    epUsed,
  }
}

export const STACK: EditStack = {
  recordId: 'record-1',
  coverId: THIRD_ID,
  versions: [
    version({ id: ROOT_ID, parentId: null, label: 'Original' }),
    version({
      id: SECOND_ID,
      parentId: ROOT_ID,
      label: 'Upscale 4x',
      width: 1360,
      height: 768,
      durationSec: 5,
      epUsed: 'coreml',
    }),
    version({ id: THIRD_ID, parentId: SECOND_ID, label: 'Remove background' }),
    version({ id: FOURTH_ID, parentId: THIRD_ID, label: 'Mask edit' }),
    version({ id: FAILED_ID, parentId: SECOND_ID, label: 'Failed run', status: 'failed' }),
  ],
}

export const EIGHT_STACK: EditStack = {
  recordId: 'record-1',
  coverId: 'version-8',
  versions: Array.from({ length: 8 }, (_, index) => {
    const number = index + 1

    return version({
      id: `version-${String(number)}`,
      parentId: number === 1 ? null : `version-${String(number - 1)}`,
      label: number === 1 ? 'Original' : `Step ${String(number)}`,
    })
  }),
}

interface RenderStripParams {
  hasEdits?: boolean
  recordKind?: RecordKind
  isCompact?: boolean
}

export function renderStrip(params: RenderStripParams = {}) {
  const { hasEdits = true, recordKind = 'image', isCompact = false } = params

  return render(
    <SWRConfig
      value={{
        provider: () => {
          return new Map()
        },
      }}
    >
      <VersionList
        recordId="record-1"
        recordKind={recordKind}
        hasEdits={hasEdits}
        isCompact={isCompact}
      />
    </SWRConfig>,
  )
}
