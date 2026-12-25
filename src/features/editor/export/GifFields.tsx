'use client'

import { GIF_RATES, GIF_WIDTHS, type GifRate, type GifWidth } from '@/core/editor/export-settings'

import { ChoiceRow } from '../panel/ChoiceRow'
import type { ExportFieldsProps } from './export-fields'
import { GIF_RATE_LABELS, GIF_WIDTH_LABELS } from './export-options'
import { changeExport } from './export-store'
import { SwitchRow } from './SwitchRow'

function handleGifWidth(gifWidth: GifWidth): void {
  changeExport({ gifWidth })
}

function handleGifRate(gifRate: GifRate): void {
  changeExport({ gifRate })
}

function handleLooping(isLooping: boolean): void {
  changeExport({ isLooping })
}

/** Width, rate and repeat of a GIF. */
export function GifFields(props: ExportFieldsProps) {
  const { gifWidth, gifRate, isLooping } = props.settings

  return (
    <>
      <ChoiceRow
        label="Width"
        options={GIF_WIDTHS}
        labels={GIF_WIDTH_LABELS}
        value={gifWidth}
        onChange={handleGifWidth}
      />
      <ChoiceRow
        label="Frame rate"
        options={GIF_RATES}
        labels={GIF_RATE_LABELS}
        value={gifRate}
        onChange={handleGifRate}
      />
      <SwitchRow label="Repeat" isOn={isLooping} onChange={handleLooping} />
    </>
  )
}
