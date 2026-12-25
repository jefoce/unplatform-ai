import { isNil, keyBy } from 'lodash-es'
import { toast } from 'sonner'

import { isNonEmptyString } from '@/core/guards'
import type { MediaKind } from '@/core/media/media-types'
import { referenceSlots, slotLabel } from '@/core/prompt-tokens'
import type {
  GenerationRecord,
  InputSnapshot,
  SnapshotItem,
} from '@/core/schemas/generation-record'
import type { ImageRecord } from '@/core/schemas/image-record'
import type { UploadItem } from '@/core/schemas/upload-item'
import { openPreview } from '@/features/preview/preview-store'
import { openUploadVersion } from '@/features/shared/open-record-at-version'
import { fetchUploads } from '@/lib/api/uploads'
import { formatBytes } from '@/lib/format'
import { toastError } from '@/lib/notify'

export interface ThumbItem {
  id: string
  kind: MediaKind
  label: string
  name: string
  missing: boolean
  sent?: string
}

const isFilled = (value: string | null | undefined): value is string => {
  return isNonEmptyString(value)
}

function sentNote(item: SnapshotItem | undefined): string | undefined {
  if (isNil(item)) {
    return undefined
  }

  const { sentWidth, sentHeight, sentBytes, format } = item

  if (isNil(sentWidth) || sentWidth === 0) {
    return undefined
  }

  if (isNil(sentHeight) || sentHeight === 0) {
    return undefined
  }

  if (isNil(sentBytes)) {
    return undefined
  }

  let formatLabel = 'image'

  if (!isNil(format)) {
    formatLabel = format.toUpperCase()
  }

  return `Sent as ${formatLabel} ${sentWidth}x${sentHeight}, ${formatBytes(sentBytes)}`
}

interface ThumbItemParams {
  snapshot: InputSnapshot
  id: string
  label: string
}

function thumbItem(params: ThumbItemParams): ThumbItem {
  const { snapshot, id, label } = params
  const item = snapshot[id]

  return {
    id,
    kind: item?.kind ?? 'image',
    label,
    name: item?.originalName ?? 'Deleted upload',
    missing: isNil(item),
    sent: sentNote(item),
  }
}

function clipThumbs(record: GenerationRecord): ThumbItem[] {
  const { tab, editSource } = record.input

  if (tab !== 'edit' || !isFilled(editSource)) {
    return []
  }

  return [thumbItem({ snapshot: record.inputsSnapshot, id: editSource, label: 'Edited video' })]
}

/** Start/end frame and reference thumbs for a record input, in display order. */
export function thumbItems(record: GenerationRecord): ThumbItem[] {
  const { tab, frames, references } = record.input
  const snapshot = record.inputsSnapshot
  const items = clipThumbs(record)

  if (tab === 'frames') {
    for (const [label, id] of [
      ['Start frame', frames.start],
      ['End frame', frames.end],
      ['Audio track', frames.audio],
    ] as const) {
      if (isFilled(id)) {
        items.push(thumbItem({ snapshot, id, label }))
      }
    }
  }

  const hasReferences = tab === 'references' || tab === 'edit'

  if (hasReferences) {
    const { slots } = referenceSlots(references, (id) => {
      return snapshot[id]?.kind
    })

    for (const id of references) {
      const slot = slots.get(id)
      let label = 'Reference'

      if (!isNil(slot)) {
        label = slotLabel(slot)
      }

      items.push(thumbItem({ snapshot, id, label }))
    }
  }

  return items
}

/** Reference thumbs for an image record, in reference order. */
export function imageReferenceThumbItems(record: ImageRecord): ThumbItem[] {
  const snapshot = record.inputsSnapshot
  const byId = snapshot ?? {}

  const { slots } = referenceSlots(record.input.references, (id) => {
    return byId[id]?.kind ?? 'image'
  })

  return record.input.references.map((id, index) => {
    const label = slotLabel(slots.get(id) ?? { kind: 'image', n: index + 1 })

    // Records written before snapshots existed keep their old thumbs.
    if (isNil(snapshot)) {
      return { id, kind: 'image', label, name: 'Reference', missing: false }
    }

    return thumbItem({ snapshot, id, label })
  })
}

export interface OpenThumbParams {
  item: ThumbItem
  items: ThumbItem[]
  index: number
}

/** Opens the uploads behind a thumb chain, toasting when the clicked file is gone. */
export async function openThumb(params: OpenThumbParams): Promise<void> {
  const { item, items, index } = params

  if (item.missing) {
    toast.error('File no longer exists')

    return
  }

  try {
    const uploads = await fetchUploads({
      ids: items.map((entry) => {
        return entry.id
      }),
    })

    const byId = keyBy(uploads, 'id')
    const current = byId[item.id]

    if (isNil(current) || current.missing === true) {
      toast.error('File no longer exists')

      return
    }

    if (openUploadVersion(current)) {
      return
    }

    const chain: UploadItem[] = []
    let chainIndex = -1

    for (const [position, entry] of items.entries()) {
      const upload = byId[entry.id]

      if (isNil(upload) || upload.missing === true) {
        continue
      }

      if (position === index) {
        chainIndex = chain.length
      }

      chain.push(upload)
    }

    openPreview({ items: chain, index: chainIndex })
  } catch (error) {
    toastError(error)
  }
}
