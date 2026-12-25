'use client'

import {
  EXPORT_EDGES,
  EXPORT_RATES,
  type ExportEdge,
  type ExportRate,
} from '@/core/editor/export-settings'

import { ChoiceRow } from '../panel/ChoiceRow'
import type { ExportFieldsProps } from './export-fields'
import { EDGE_LABELS, RATE_LABELS } from './export-options'
import { changeExport } from './export-store'

function handleEdge(edge: ExportEdge): void {
  changeExport({ edge })
}

function handleRate(rate: ExportRate): void {
  changeExport({ rate })
}

/** Size and frame rate, the same for every video format. */
export function PictureFields(props: ExportFieldsProps) {
  const { edge, rate } = props.settings

  return (
    <>
      <ChoiceRow
        label="Resolution"
        options={EXPORT_EDGES}
        labels={EDGE_LABELS}
        value={edge}
        onChange={handleEdge}
      />
      <ChoiceRow
        label="Frame rate"
        options={EXPORT_RATES}
        labels={RATE_LABELS}
        value={rate}
        onChange={handleRate}
      />
    </>
  )
}
