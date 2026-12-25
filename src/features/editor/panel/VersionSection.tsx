'use client'

import { isNil } from 'lodash-es'
import useSWR from 'swr'

import type { EditorClip } from '@/core/editor/types'
import type { EditStack } from '@/core/schemas/edit-stack'
import { plural } from '@/core/text'
import {
  type RefVersionRow,
  refVersionRows,
  refVersionThumb,
} from '@/features/media-picker/references/reference-versions'
import { ReferenceVersionChip } from '@/features/media-picker/references/ReferenceVersionChip'
import { useRecordVersions } from '@/features/media-picker/references/use-record-versions'
import { editorSourceKey, fetchEditorSource } from '@/lib/api/editor'
import { thumbUrl } from '@/lib/api/media-urls'
import { toastError } from '@/lib/notify'
import { RetryImage } from '@/ui/RetryImage'

import { showVersion } from '../show-version'
import { PanelSection } from './PanelSection'

interface VersionSectionProps {
  clip: EditorClip
}

interface PictureParams {
  clip: EditorClip
  recordId: string
  used: RefVersionRow | undefined
}

/** The version as History shows it, so a graded one has its colors here too. */
function versionPicture(params: PictureParams): string {
  const { clip, recordId, used } = params

  if (isNil(used)) {
    return thumbUrl({ ref: clip.sourceRef, w: 240 })
  }

  return refVersionThumb({ recordId, version: used.version, w: 240 })
}

function versionRows(stack: EditStack | null, shownId: string | null): RefVersionRow[] {
  if (isNil(stack)) {
    return []
  }

  return refVersionRows(stack, shownId)
}

function versionHint(others: number): string {
  if (others > 0) {
    return `${plural(others, 'other version')}. Press the V button to change it`
  }

  return 'This item has one version'
}

/** Which version of a History item the clip shows, with a menu for the other ones. */
export function VersionSection(props: VersionSectionProps) {
  const { clip } = props

  const { data: info } = useSWR(editorSourceKey(clip.sourceRef), () => {
    return fetchEditorSource(clip.sourceRef)
  })

  const output = info?.output ?? null
  const stack = useRecordVersions(output?.recordId ?? '', !isNil(output?.versionId))

  if (isNil(output)) {
    return null
  }

  // The clip shows the picture before the grade, and grades it itself.
  const shownId = clip.gradeVersionId ?? output.versionId
  const rows = versionRows(stack, shownId)
  const [used] = rows
  const others = rows.length - 1

  const handleSelect = (versionId: string) => {
    void showVersion(clip, versionId).catch(toastError)
  }

  return (
    <PanelSection title="Version">
      <div data-clip-version className="flex items-center gap-3">
        <div className="relative aspect-video w-28 shrink-0 overflow-hidden rounded-chip bg-stage">
          <RetryImage
            src={versionPicture({ clip, recordId: output.recordId, used })}
            alt=""
            className="size-full object-contain"
          />
          <ReferenceVersionChip
            recordId={output.recordId}
            versionCount={rows.length}
            selectedVersionId={shownId}
            onSelect={handleSelect}
          />
        </div>
        <div className="min-w-0 text-xs">
          <p className="truncate font-medium text-fg">{used?.label ?? 'Original'}</p>
          <p className="text-fg-3">{versionHint(others)}</p>
        </div>
      </div>
    </PanelSection>
  )
}
