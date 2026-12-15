'use client'

import { isNil } from 'lodash-es'

import type { RESTORE_KINDS } from '@/core/tools/restore'
import { RESTORE_COLOR_EXISTS_MESSAGE } from '@/core/tools/restore-gate'

import { RestoreRow } from './restore-row'
import { ToolGroupHeader } from './tool-group-header'
import { useBuiltinModels } from './use-builtin-models'

export type RestoreKind = (typeof RESTORE_KINDS)[number]

interface RestoreRowSpec {
  title: string
  description: string
  modelId: string
}

const RESTORE_ROWS: Record<RestoreKind, RestoreRowSpec> = {
  faces: {
    title: 'Faces',
    description: 'Repairs human faces. Not for stylized or masked faces.',
    modelId: 'gfpgan-1-4',
  },
  denoise: {
    title: 'Denoise',
    description: 'Remove noise and grain',
    modelId: 'nafnet-sidd',
  },
  colorize: {
    title: 'Colorize',
    description: 'Add color to a black and white photo',
    modelId: 'ddcolor-tiny',
  },
}

function reasonFor(kind: RestoreKind, hasColor: boolean): string | null {
  if (kind === 'colorize' && hasColor) {
    return RESTORE_COLOR_EXISTS_MESSAGE
  }

  return null
}

interface RestoreRowsProps {
  kinds: readonly RestoreKind[]
  selectedKind: RestoreKind
  hasCustomSelection: boolean
  hasColor: boolean
  isDownloading: boolean
  onSelect: (kind: RestoreKind) => void
  onDownload: (modelId: string) => void
}

/**
 * Built-in Restore rows with install and color state.
 */
export function RestoreRows(props: RestoreRowsProps) {
  const models = useBuiltinModels()

  return (
    <div role="radiogroup" aria-label="Restore" className="space-y-1">
      <ToolGroupHeader label="Built in" />

      {props.kinds.map((rowKind) => {
        const row = RESTORE_ROWS[rowKind]

        const model = models.find((entry) => {
          return entry.id === row.modelId
        })

        const reason = reasonFor(rowKind, props.hasColor)

        return (
          <RestoreRow
            key={rowKind}
            rowKind={rowKind}
            row={row}
            model={model}
            reason={reason}
            isSelected={!props.hasCustomSelection && props.selectedKind === rowKind}
            isDisabled={!isNil(reason)}
            isDownloading={props.isDownloading}
            onSelect={props.onSelect}
            onDownload={props.onDownload}
          />
        )
      })}
    </div>
  )
}
