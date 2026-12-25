'use client'

import type { RecordKind } from '@/core/feed/grid-item'
import type { InputSnapshot } from '@/core/schemas/generation-record'

import { SceneRefButton } from './SceneRefButton'

interface SceneRefButtonsProps {
  recordId: string
  recordKind: RecordKind
  snapshot: InputSnapshot
}

/** One button for every reference that was made in 3D. */
export function SceneRefButtons(props: SceneRefButtonsProps) {
  const { recordId, recordKind, snapshot } = props

  const uploadIds = Object.keys(snapshot).filter((id) => {
    return Boolean(snapshot[id]?.scene)
  })

  const isSingle = uploadIds.length === 1

  return uploadIds.map((uploadId, index) => {
    const label = isSingle ? 'Open 3D scene' : `Open 3D scene ${String(index + 1)}`

    return (
      <SceneRefButton
        key={uploadId}
        recordId={recordId}
        recordKind={recordKind}
        uploadId={uploadId}
        label={label}
      />
    )
  })
}
