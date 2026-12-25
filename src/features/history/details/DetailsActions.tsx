'use client'

import { isNil } from 'lodash-es'
import { Trash2 } from 'lucide-react'

import type { FriendlyError } from '@/core/provider-errors/types'
import type { EditVersion } from '@/core/schemas/edit-stack'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import { ErrorDetailsPopover } from '@/features/shared/ErrorDetailsPopover'
import { closeViewers } from '@/features/viewers/close-viewers'
import { videoItem } from '@/lib/feed/video-item'
import { formatDate } from '@/lib/format'
import { useAsyncAction } from '@/lib/use-async-action'
import { Button } from '@/ui/Button'

import { confirmDeleteAction } from '../actions/confirm-delete'
import { MoreMenu } from '../actions/MoreMenu'
import {
  deleteRecord,
  rerunRecord,
  saveRecordVideo,
  toggleFavorite,
} from '../actions/record-actions'
import { recordError } from '../actions/record-view'
import { detailsCreatedAt } from './details-time'
import { DetailsActionButtons } from './DetailsActionButtons'
import { DetailsVideoTime } from './DetailsVideoTime'

interface DetailsActionsProps {
  record: GenerationRecord

  /**
   * Run the details show. Reuse and Regenerate read its input.
   */
  shown: GenerationRecord

  /**
   * Turns Reuse and Regenerate off, so they never read the input of another run.
   */
  isInputUnknown?: boolean
  version: EditVersion | null
  isActive: boolean
  onDeleted?: () => void
}

/** Friendly error for failed records, null for every other status. */
function failedRecordError(record: GenerationRecord): FriendlyError | null {
  if (record.status !== 'failed') {
    return null
  }

  return recordError(record)
}

interface DetailsFooterParams {
  record: GenerationRecord
  shown: GenerationRecord
}

/** Actions and the error shown for one details record. */
function useDetailsFooter(params: DetailsFooterParams) {
  const { record, shown } = params
  const friendly = failedRecordError(record)

  const reuse = useAsyncAction(async () => {
    const isLoaded = await rerunRecord(shown)

    if (!isLoaded) {
      return
    }

    closeViewers()
  })

  const handleDownload = () => {
    return void saveRecordVideo(record)
  }

  const handleFavorite = () => {
    return void toggleFavorite(record)
  }

  return { friendly, handleDownload, handleFavorite, reuse }
}

/** Timestamps on the left, hover actions on the right, delete dialog for failed records. */
export function DetailsActions(props: DetailsActionsProps) {
  const { record, shown, version, isActive } = props
  const { friendly, handleDownload, handleFavorite, reuse } = useDetailsFooter(props)

  const isFailed = record.status === 'failed'

  const handleConfirmDelete = () => {
    return deleteRecord(record)
  }

  const handleDelete = () => {
    void confirmDeleteAction({
      label: 'Delete video',
      title: 'Delete video?',
      description: 'Delete this video and its files? This cannot be undone.',
      onConfirm: handleConfirmDelete,
      onDeleted: props.onDeleted,
      recordId: record.id,
    })
  }

  return (
    <div className="relative mt-auto h-6 shrink-0">
      <div className="flex h-6 items-center justify-between text-xs text-fg-2 transition-opacity duration-150 group-hover/card:pointer-events-none group-hover/card:opacity-0 group-has-focus-visible/card:pointer-events-none group-has-focus-visible/card:opacity-0 group-has-data-[state=open]/card:pointer-events-none group-has-data-[state=open]/card:opacity-0">
        <span>{formatDate(detailsCreatedAt(record.createdAt, version))}</span>
        <DetailsVideoTime record={shown} version={version} isActive={isActive} />
      </div>
      <div className="pointer-events-none absolute inset-0 flex h-6 items-center gap-1.5 opacity-0 transition-opacity duration-150 group-hover/card:pointer-events-auto group-hover/card:opacity-100 group-has-focus-visible/card:pointer-events-auto group-has-focus-visible/card:opacity-100 group-has-data-[state=open]/card:pointer-events-auto group-has-data-[state=open]/card:opacity-100">
        <Button
          size="sm"
          variant="ghost"
          className="h-5.5 rounded-chip px-4 text-xxs font-semibold text-fg hover:bg-hover"
          disabled={props.isInputUnknown}
          onClick={reuse.run}
        >
          Reuse
        </Button>
        {!isNil(friendly) && (
          <ErrorDetailsPopover
            error={friendly}
            className="h-5.5 rounded-chip px-4 text-xxs font-semibold text-fg"
          />
        )}
        <DetailsActionButtons
          record={record}
          onDownload={handleDownload}
          onFavorite={handleFavorite}
        />
        {isFailed && (
          <button
            type="button"
            aria-label="Remove"
            onClick={handleDelete}
            className="ml-auto inline-flex h-6 w-7.5 items-center justify-center rounded-control text-danger transition hover:bg-danger/10"
          >
            <Trash2 size={14} aria-hidden />
          </button>
        )}
        {!isFailed && (
          <MoreMenu
            item={videoItem(record)}
            inputRecord={shown}
            isInputUnknown={props.isInputUnknown}
            onDeleted={props.onDeleted}
            variant="panel"
            className="ml-auto h-6 w-7.5 rounded-control border-0"
            isCompact
          />
        )}
      </div>
    </div>
  )
}
