'use client'

import { isNil } from 'lodash-es'

import { isRecordSource } from '@/core/schemas/tool-record'
import type { ToolModeInput } from '@/core/tools/tool-mode-input'
import { ReferenceVersionChip } from '@/features/media-picker/references/ReferenceVersionChip'
import { Chip } from '@/ui/Chip'

import type { ToolInputDisplay } from './tool-input-display-types'

const BADGE_CLASSES =
  'absolute right-1 bottom-1 z-20 h-5 bg-vignette px-1.5 text-xxs text-fg tabular-nums'

interface ToolInputVersionBadgeProps {
  input: ToolModeInput
  display: ToolInputDisplay
  onVersion: (versionId: string) => void
}

/**
 * Version badge on the input thumbnail, a picker chip for records and a
 * read-only count for uploads cut from a record.
 */
export function ToolInputVersionBadge(props: ToolInputVersionBadgeProps) {
  const { input, display } = props

  if (isRecordSource(input.source)) {
    if (isNil(input.recordId)) {
      return null
    }

    return (
      <ReferenceVersionChip
        recordId={input.recordId}
        versionCount={display.versionCount}
        selectedVersionId={input.versionId}
        onSelect={props.onVersion}
      />
    )
  }

  if (display.versionCount < 2 || isNil(display.versionNumber)) {
    return null
  }

  return (
    <Chip size="sm" aria-hidden className={BADGE_CLASSES}>
      {`V${String(display.versionNumber)}`}
    </Chip>
  )
}
