'use client'

import type { ReactNode } from 'react'

import type { ExportFormat } from '@/core/editor/export-settings'

import type { ExportFieldsProps } from './export-fields'
import { GifFields } from './GifFields'
import { MovFields } from './MovFields'
import { Mp4Fields } from './Mp4Fields'
import { WavFields } from './WavFields'

const FIELDS = {
  mp4: Mp4Fields,
  mov: MovFields,
  gif: GifFields,
  wav: WavFields,
} satisfies Record<ExportFormat, (props: ExportFieldsProps) => ReactNode>

/** Settings of the picked format. Only what changes its file is shown. */
export function ExportFields(props: ExportFieldsProps) {
  const Fields = FIELDS[props.settings.format]

  return <Fields settings={props.settings} />
}
