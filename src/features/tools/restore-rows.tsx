'use client'

import { isNil } from 'lodash-es'

import type { RESTORE_KINDS } from '@/core/tools/restore'
import { RESTORE_COLOR_EXISTS_MESSAGE } from '@/core/tools/restore-gate'
import { RESTORE_KIND_SPEC } from '@/core/tools/tool-option-choice-specs'

import { RestoreRow } from './restore-row'
import { ToolGroupHeader } from './tool-group-header'
import { useBuiltinModels } from './use-builtin-models'

export type RestoreKind = (typeof RESTORE_KINDS)[number]

const RESTORE_MODEL_BY_KIND: Record<RestoreKind, string> = {
  faces: 'gfpgan-1-4',
  denoise: 'nafnet-sidd',
  colorize: 'ddcolor-tiny',
}

function rowOf(kind: RestoreKind) {
  const choice = RESTORE_KIND_SPEC.choices.find((candidate) => {
    return candidate.value === kind
  })

  return {
    title: choice?.label ?? kind,
    description: choice?.detail ?? '',
    modelId: RESTORE_MODEL_BY_KIND[kind],
  }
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
        const row = rowOf(rowKind)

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
