'use client'

import { isNil } from 'lodash-es'
import useSWR from 'swr'

import { swapSource } from '@/core/editor/source-edits'
import type { EditorClip } from '@/core/editor/types'
import { plural } from '@/core/text'
import {
  type RefVersionRow,
  refVersionRows,
} from '@/features/media-picker/references/reference-versions'
import { ReferenceVersionChip } from '@/features/media-picker/references/ReferenceVersionChip'
import { useRecordVersions } from '@/features/media-picker/references/use-record-versions'
import { editorSourceKey, fetchEditorSource } from '@/lib/api/editor'
import { thumbUrl } from '@/lib/api/media-urls'
import { toastError } from '@/lib/notify'
import { RetryImage } from '@/ui/RetryImage'

import { useEditorStore } from '../editor-store'
import { outputUpload } from '../output-upload'
import { PanelSection } from './PanelSection'

interface VersionSectionProps {
  clip: EditorClip
}

/** Puts another version into the clip. Place, trim and effects stay. */
async function showVersion(clip: EditorClip, versionId: string): Promise<void> {
  const { output } = await fetchEditorSource(clip.sourceRef)

  if (isNil(output)) {
    return
  }

  const { recordKind, recordId } = output
  const isImage = recordKind === 'image'
  const outputId = isImage ? versionId : null
  const upload = await outputUpload({ recordKind, recordId, outputId, versionId })
  const toRef = `uploads/${upload.id}`
  const info = await fetchEditorSource(toRef)

  useEditorStore.getState().edit((project) => {
    return swapSource({ project, clipId: clip.id, fromRef: clip.sourceRef, toRef, info })
  })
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

  let rows: RefVersionRow[] = []

  if (!isNil(stack)) {
    rows = refVersionRows(stack, output.versionId)
  }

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
            src={thumbUrl({ ref: clip.sourceRef, w: 240 })}
            alt=""
            className="size-full object-contain"
          />
          <ReferenceVersionChip
            recordId={output.recordId}
            versionCount={rows.length}
            selectedVersionId={output.versionId}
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
