'use client'

import { WAV_BITS, type WavBits } from '@/core/editor/export-settings'

import { ChoiceRow } from '../panel/ChoiceRow'
import type { ExportFieldsProps } from './export-fields'
import { BITS_LABELS } from './export-options'
import { changeExport } from './export-store'
import { SampleField } from './SampleField'

function handleBits(wavBits: WavBits): void {
  changeExport({ wavBits })
}

/** Sound without loss. */
export function WavFields(props: ExportFieldsProps) {
  const { settings } = props

  return (
    <>
      <ChoiceRow
        label="Depth"
        options={WAV_BITS}
        labels={BITS_LABELS}
        value={settings.wavBits}
        onChange={handleBits}
      />
      <SampleField settings={settings} />
    </>
  )
}
