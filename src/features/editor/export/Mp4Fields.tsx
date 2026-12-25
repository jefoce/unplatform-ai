'use client'

import {
  AUDIO_KBPS,
  type AudioKbps,
  EXPORT_EFFORTS,
  EXPORT_QUALITIES,
  type ExportEffort,
  type ExportQuality,
  VIDEO_MBPS_MAX,
  VIDEO_MBPS_MIN,
} from '@/core/editor/export-settings'

import { ChoiceRow } from '../panel/ChoiceRow'
import { ValueSlider } from '../panel/ValueSlider'
import type { ExportFieldsProps } from './export-fields'
import { AUDIO_LABELS, EFFORT_LABELS, QUALITY_DETAILS, QUALITY_LABELS } from './export-options'
import { changeExport } from './export-store'
import { PictureFields } from './PictureFields'
import { SampleField } from './SampleField'
import { SwitchRow } from './SwitchRow'

function handleQuality(quality: ExportQuality): void {
  changeExport({ quality })
}

function handleMbps(videoMbps: number): void {
  changeExport({ videoMbps })
}

function handleEffort(effort: ExportEffort): void {
  changeExport({ effort })
}

function handleSound(hasSound: boolean): void {
  changeExport({ hasSound })
}

function handleKbps(audioKbps: AudioKbps): void {
  changeExport({ audioKbps })
}

function mbps(value: number): string {
  return `${value} Mbps`
}

/** H.264: size, rate, quality or bitrate, encoder time and sound. */
export function Mp4Fields(props: ExportFieldsProps) {
  const { settings } = props
  const { quality, videoMbps, effort, hasSound, audioKbps } = settings

  return (
    <>
      <PictureFields settings={settings} />
      <ChoiceRow
        label="Quality"
        options={EXPORT_QUALITIES}
        labels={QUALITY_LABELS}
        details={QUALITY_DETAILS}
        value={quality}
        onChange={handleQuality}
      />
      {quality === 'bitrate' && (
        <ValueSlider
          label="Bitrate"
          value={videoMbps}
          min={VIDEO_MBPS_MIN}
          max={VIDEO_MBPS_MAX}
          resetTo={12}
          format={mbps}
          onChange={handleMbps}
        />
      )}
      <ChoiceRow
        label="Encoding"
        options={EXPORT_EFFORTS}
        labels={EFFORT_LABELS}
        value={effort}
        onChange={handleEffort}
      />
      <SwitchRow label="Sound" isOn={hasSound} onChange={handleSound} />
      {hasSound && (
        <>
          <ChoiceRow
            label="Sound rate"
            options={AUDIO_KBPS}
            labels={AUDIO_LABELS}
            value={audioKbps}
            onChange={handleKbps}
          />
          <SampleField settings={settings} />
        </>
      )}
    </>
  )
}
