'use client'

import { SAMPLE_RATES, type SampleRate } from '@/core/editor/export-settings'

import { ChoiceRow } from '../panel/ChoiceRow'
import type { ExportFieldsProps } from './export-fields'
import { SAMPLE_LABELS } from './export-options'
import { changeExport } from './export-store'

function handleSample(sampleRate: SampleRate): void {
  changeExport({ sampleRate })
}

/** Samples per second of the sound. */
export function SampleField(props: ExportFieldsProps) {
  return (
    <ChoiceRow
      label="Sample rate"
      options={SAMPLE_RATES}
      labels={SAMPLE_LABELS}
      value={props.settings.sampleRate}
      onChange={handleSample}
    />
  )
}
