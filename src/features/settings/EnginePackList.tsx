'use client'

import { isEmpty } from 'lodash-es'

import { ENGINE_PACK_UNAVAILABLE_NOTE, type EnginePackView } from '@/core/engines/engine-types'

import { EnginePackRow } from './EnginePackRow'

interface EnginePackListProps {
  isSupported: boolean | undefined
  packs: readonly EnginePackView[]
  isLoading: boolean
  hasError: boolean
  onDownload: (id: string) => Promise<void>
  onCancel: (id: string) => Promise<void>
  onDelete: (id: string) => Promise<void>
}

/**
 * Engine packs available for this computer.
 */
export function EnginePackList(props: EnginePackListProps) {
  const { packs } = props

  if (props.hasError) {
    return (
      <p role="alert" className="text-xxs text-danger">
        Could not load the engine packs.
      </p>
    )
  }

  if (props.isSupported === false) {
    return <p className="text-xxs text-fg-3">{ENGINE_PACK_UNAVAILABLE_NOTE}</p>
  }

  if (props.isLoading && isEmpty(packs)) {
    return <p className="text-xxs text-fg-3">Loading engine packs...</p>
  }

  return (
    <div className="space-y-2">
      {packs.map((pack) => {
        return (
          <EnginePackRow
            key={pack.id}
            pack={pack}
            onDownload={props.onDownload}
            onCancel={props.onCancel}
            onDelete={props.onDelete}
          />
        )
      })}
    </div>
  )
}
