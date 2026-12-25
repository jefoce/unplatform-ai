'use client'

import { isNil } from 'lodash-es'

import type { ToolItemView } from '@/core/feed/grid-item'
import { canonicalizePrompt } from '@/core/prompt-tokens'
import type { EditVersion } from '@/core/schemas/edit-stack'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import { isGenerationActiveStatus } from '@/core/types'
import { stageVersionIdOf, useHistoryVersionStore } from '@/features/shared/history-version-store'
import { type HistoryItem, type ImageGridItem, isVideoItem } from '@/lib/feed/history-item'
import { imageRecordSlots, recordSlots } from '@/lib/feed/record-selectors'
import { videoItem } from '@/lib/feed/video-item'

import { DetailsActions } from './DetailsActions'
import { DetailsPanelHeader } from './DetailsPanelHeader'
import { DetailsPrompt } from './DetailsPrompt'
import { DetailsSettings } from './DetailsSettings'
import { DetailsSource } from './DetailsSource'
import { ImageActions } from './ImageActions'
import { ImageSettings } from './ImageSettings'
import { InputThumbs } from './InputThumbs'
import { MaskCompositeDetail } from './MaskCompositeDetail'
import { SceneRefButtons } from './SceneRefButtons'
import { imageReferenceThumbItems, thumbItems } from './thumb-item'
import { ToolDetails } from './ToolDetails'
import { useEditStack } from './use-edit-stack'
import { useEditVersionRecord } from './use-edit-version-record'
import {
  maskDisplayItemOf,
  shownImageItem,
  useMaskVersionGeneration,
} from './use-mask-version-generation'
import { VersionList } from './VersionList'

interface DetailsPanelProps {
  item: HistoryItem
  onDeleted?: () => void

  /**
   * Keeps the model chip and price clear of the viewer close button.
   */
  topRightInset?: boolean

  /**
   * Drops the full-height viewer layout for a list row.
   */
  isCompact?: boolean
}

const PANEL_CLASSES =
  'relative flex w-full flex-col gap-3 overflow-hidden rounded-control border border-line bg-page-2 p-3'

function panelClasses(isCompact: boolean): string {
  if (isCompact) {
    return `${PANEL_CLASSES} pb-3`
  }

  return `${PANEL_CLASSES} h-full min-h-0 pb-4`
}

interface VideoBodyParams {
  record: GenerationRecord

  /**
   * Run whose prompt and settings show: the edit behind the viewed version, or the record.
   */
  shown: GenerationRecord

  /**
   * True while the run behind an edited version is not known.
   */
  isUnknown: boolean
  version: EditVersion | null
  isActive: boolean
  tool: ToolItemView | undefined
  isPlaceholder: boolean
  onDeleted?: () => void
  isCompact?: boolean
}

/**
 * Prompt, inputs, settings and actions for one video record.
 */
function videoBody(params: VideoBodyParams) {
  const { record, shown, isUnknown, version, isActive, isCompact, tool, isPlaceholder } = params
  const hasInput = isNil(tool) && !isUnknown
  const { counts, slots } = recordSlots(shown)
  const plain = canonicalizePrompt(shown.input.prompt, counts)

  return (
    <>
      <div className="flex shrink-0 flex-col gap-3">
        {hasInput && (
          <DetailsPrompt
            plain={plain}
            counts={counts}
            slots={slots}
            snapshot={shown.inputsSnapshot}
          />
        )}
        {!isNil(tool) && <ToolDetails tool={tool} />}
        {hasInput && <InputThumbs items={thumbItems(shown)} />}
        {hasInput && (
          <SceneRefButtons recordId={shown.id} recordKind="video" snapshot={shown.inputsSnapshot} />
        )}
        {hasInput && <DetailsSettings record={shown} />}
      </div>
      <VersionList
        recordId={record.id}
        recordKind="video"
        hasEdits={!isNil(record.edits)}
        isCompact={isCompact}
      />
      {!isPlaceholder && (
        <div data-details-footer="" className="mt-auto shrink-0">
          <DetailsActions
            record={record}
            shown={shown}
            isInputUnknown={isUnknown}
            version={version}
            isActive={isActive}
            onDeleted={params.onDeleted}
          />
        </div>
      )}
    </>
  )
}

/**
 * Prompt, supported settings and actions for one image output.
 */
function imageBody(params: ImageBodyParams) {
  const { item, isCompact, displayItem = null } = params
  const shown = shownImageItem(item, displayItem)
  const { tool } = shown
  const { counts, slots } = imageRecordSlots(shown.source)
  const plain = canonicalizePrompt(shown.source.input.prompt, counts)

  return (
    <>
      <div className="flex shrink-0 flex-col gap-3">
        {isNil(tool) && (
          <DetailsPrompt
            plain={plain}
            counts={counts}
            slots={slots}
            snapshot={shown.source.inputsSnapshot ?? {}}
          />
        )}
        {!isNil(tool) && <ToolDetails tool={tool} />}
        {isNil(tool) && <InputThumbs items={imageReferenceThumbItems(shown.source)} />}
        <SceneRefButtons
          recordId={shown.recordId}
          recordKind="image"
          snapshot={shown.source.inputsSnapshot ?? {}}
        />
        {isNil(tool) && <ImageSettings item={shown} />}
        {!isNil(shown.source.maskComposite) && (
          <MaskCompositeDetail report={shown.source.maskComposite} />
        )}
      </div>
      <VersionList
        recordId={item.recordId}
        recordKind="image"
        hasEdits={!isNil(item.source.edits)}
        isCompact={isCompact}
      />
      {isNil(item.toolRunId) && (
        <div data-details-footer="" className="mt-auto shrink-0">
          <ImageActions item={item} version={params.version} onDeleted={params.onDeleted} />
        </div>
      )}
    </>
  )
}

interface ImageBodyParams {
  item: ImageGridItem
  version: EditVersion | null
  displayItem?: ImageGridItem | null
  onDeleted?: () => void
  isCompact?: boolean
}

interface BodyParams {
  item: HistoryItem
  version: EditVersion | null
  editRecord: GenerationRecord | null
  isUnknown: boolean
  isActive: boolean
  displayItem?: ImageGridItem | null
  onDeleted?: () => void
  isCompact?: boolean
}

/**
 * Tool of a saved tool result, unless an edit made the version on show.
 */
function videoToolOf(
  item: HistoryItem,
  editRecord: GenerationRecord | null,
): ToolItemView | undefined {
  if (isNil(editRecord)) {
    return item.tool
  }

  return undefined
}

function body(params: BodyParams) {
  if (isVideoItem(params.item)) {
    return videoBody({
      record: params.item.source,
      shown: params.editRecord ?? params.item.source,
      isUnknown: params.isUnknown,
      version: params.version,
      isActive: params.isActive,
      tool: videoToolOf(params.item, params.editRecord),
      isPlaceholder: !isNil(params.item.toolRunId),
      onDeleted: params.onDeleted,
      isCompact: params.isCompact,
    })
  }

  return imageBody({
    item: params.item,
    version: params.version,
    displayItem: params.displayItem,
    onDeleted: params.onDeleted,
    isCompact: params.isCompact,
  })
}

/**
 * Details for one grid item, video or image.
 */
function useViewedVersion(item: HistoryItem): EditVersion | null {
  const { stack } = useEditStack(item.recordId, !isNil(item.source.edits))

  const viewed = useHistoryVersionStore((state) => {
    return state.viewed
  })

  if (isNil(stack)) {
    return null
  }

  const versionId = stageVersionIdOf({ item, viewed, versions: stack.versions })

  if (isNil(versionId)) {
    return null
  }

  return (
    stack.versions.find((version) => {
      return version.id === versionId
    }) ?? null
  )
}

export function DetailsPanel(props: DetailsPanelProps) {
  const { item, isCompact = false, topRightInset: hasTopRightInset = false } = props
  const isActive = isVideoItem(item) && isGenerationActiveStatus(item.source.status)
  const { tool } = item
  const viewedVersion = useViewedVersion(item)
  const { record: editRecord, isUnknown } = useEditVersionRecord(viewedVersion)

  const maskView = useMaskVersionGeneration(
    item.recordId,
    !isVideoItem(item) && (!isNil(item.source.edits) || item.versionCount > 0),
  )

  const displayItem = maskDisplayItemOf(maskView)
  let headerItem: HistoryItem | null = displayItem

  if (!isNil(editRecord)) {
    headerItem = videoItem(editRecord)
  }

  return (
    <div data-details-panel="" className={panelClasses(isCompact)}>
      <DetailsPanelHeader
        item={item}
        displayItem={headerItem}
        hasTopRightInset={hasTopRightInset}
      />

      {isNil(tool) && <DetailsSource record={item.source} />}

      {body({
        item,
        version: viewedVersion,
        editRecord,
        isUnknown,
        isActive,
        displayItem,
        onDeleted: props.onDeleted,
        isCompact,
      })}
    </div>
  )
}
