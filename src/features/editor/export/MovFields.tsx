'use client'

import { PRORES_KINDS, type ProresKind } from '@/core/editor/export-settings'

import { ChoiceRow } from '../panel/ChoiceRow'
import type { ExportFieldsProps } from './export-fields'
import { PRORES_LABELS } from './export-options'
import { changeExport } from './export-store'
import { PictureFields } from './PictureFields'
import { SampleField } from './SampleField'
import { SwitchRow } from './SwitchRow'

function handleSound(hasSound: boolean): void {
  changeExport({ hasSound })
}

function handleProres(prores: ProresKind): void {
  changeExport({ prores })
}

/** ProRes for other editors. */
export function MovFields(props: ExportFieldsProps) {
  const { settings } = props

  return (
    <>
      <PictureFields settings={settings} />
      <ChoiceRow
        label="ProRes"
        options={PRORES_KINDS}
        labels={PRORES_LABELS}
        value={settings.prores}
        onChange={handleProres}
      />
      <SwitchRow label="Sound" isOn={settings.hasSound} onChange={handleSound} />
      {settings.hasSound && <SampleField settings={settings} />}
    </>
  )
}
