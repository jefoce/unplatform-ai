import { isEmpty, isNil, uniqBy } from 'lodash-es'
import { toast } from 'sonner'
import { mutate } from 'swr'

import { isNonEmptyString } from '@/core/guards'
import { acceptFiles } from '@/core/media/media-kinds'
import { getPreset } from '@/core/presets'
import type { UploadItem } from '@/core/schemas/upload-item'
import { useVideoToolModeStore } from '@/features/generator/panel/video-tool-mode-store'
import { addBlockReason, referenceRoom } from '@/features/generator/reference-rules'
import { useGeneratorStore } from '@/features/generator/store/store'
import { addImageReferences } from '@/features/image-generator/mask-replace'
import { toolInputFromUpload } from '@/features/image-generator/tool-input-picker'
import { useToolModeStore } from '@/features/image-generator/tool-mode-store'
import {
  closeMediaPicker,
  type PickerRequest,
  type PickerToggleMode,
  useMediaPickerStore,
} from '@/features/media-picker/picker/store'
import { linkDroppedPaths } from '@/features/shared/link-dropped'
import { currentWorkspaceTab } from '@/features/shared/use-workspace-tab'
import { uploadFiles } from '@/lib/api/uploads'
import { toastError } from '@/lib/notify'

import { ingestTarget } from './ingest-target'

// Each tool store keeps its own ordinal, so a drop in one tab never cancels
// a pending drop in the other.
const toolInputRequests = new WeakMap<object, number>()

function nextToolInputRequest(store: object): number {
  const request = (toolInputRequests.get(store) ?? 0) + 1

  toolInputRequests.set(store, request)

  return request
}

/** Adds the references that fit, reporting every new upload that did not. */
function addToReferences(items: UploadItem[]): void {
  const state = useGeneratorStore.getState()
  const preset = getPreset(state.presetId)
  const before = state.references
  const room = referenceRoom({ preset, references: before, uploadsById: state.uploadsById })

  const offered = uniqBy(items, 'id').filter((item) => {
    return !before.includes(item.id)
  })

  let reason: string | null = null

  for (const item of offered) {
    const blocked = addBlockReason({ kind: item.kind, room, preset })

    if (!isNil(blocked)) {
      reason ??= blocked

      continue
    }

    if (item.kind !== 'unknown') {
      room[item.kind] -= 1
    }
  }

  state.addReferences(items)

  const added = useGeneratorStore.getState().references.length - before.length
  const missing = offered.length - added

  if (missing > 0 && !isNil(reason)) {
    reportSkipped({ count: missing, reason })
  }
}

/**
 * Adds image references through the replace confirm and shared cap.
 */
function addToImageReferences(items: UploadItem[]): void {
  addImageReferences(items)
}

/** Attaches uploads to the active tab. */
/**
 * A paste or drop in tool mode replaces the tool input, like Replace.
 * Returns false when tool mode is off so the tab routes as usual.
 */
function routeToActiveTool(items: UploadItem[]): boolean {
  const store = currentWorkspaceTab() === 'image' ? useToolModeStore : useVideoToolModeStore
  const { toolKind, setInput } = store.getState()

  if (isNil(toolKind)) {
    return false
  }

  const [first] = items

  if (!isNil(first)) {
    const request = nextToolInputRequest(store)
    const startInput = store.getState().input

    void toolInputFromUpload(first, first.kind)
      .then((input) => {
        const now = store.getState()

        if (
          request !== toolInputRequests.get(store) ||
          now.toolKind !== toolKind ||
          now.input !== startInput
        ) {
          return
        }

        setInput(input)
      })
      .catch(toastError)
  }

  return true
}

function route(items: UploadItem[]): void {
  if (routeToActiveTool(items)) {
    return
  }

  if (currentWorkspaceTab() === 'image') {
    addToImageReferences(items)

    return
  }

  const state = useGeneratorStore.getState()

  if (state.tab === 'references') {
    addToReferences(items)

    return
  }

  const preset = getPreset(state.presetId)
  let slot: 'start' | 'end' = 'start'

  const hasStart = isNonEmptyString(state.frames.start)
  const hasEnd = isNonEmptyString(state.frames.end)

  if (hasStart && preset.frames.end && !hasEnd) {
    slot = 'end'
  }

  const image = items.find((item) => {
    return item.kind === 'image'
  })

  if (!image) {
    toast.error('Frames need an image')

    return
  }

  state.setFrame(slot, image)
}

interface SkipReport {
  count: number
  reason: string
}

/** One toast for every file the target refused. */
function reportSkipped(report: SkipReport): void {
  const { count, reason } = report
  const suffix = count === 1 ? '' : 's'

  toast(`Skipped ${count} file${suffix} (${reason})`)
}

function revalidateUploads(): void {
  void mutate(
    (key) => {
      return Array.isArray(key) && key[0] === 'uploads'
    },
    undefined,
    { revalidate: true },
  )
}

interface AddResult {
  skipped: number
  reason: string | null
}

/** Adds each new upload once, leaving attached ids alone without counting them. */
function applyAdd(mode: PickerToggleMode, items: UploadItem[]): AddResult {
  const unique = uniqBy(items, 'id')
  const selected = mode.getSelectedIds()
  let skipped = 0
  let reason: string | null = null

  for (const item of unique) {
    if (selected.includes(item.id)) {
      continue
    }

    const blocked = mode.canAdd(item)

    if (!isNil(blocked)) {
      skipped += 1
      reason ??= blocked

      continue
    }

    mode.onAdd(item)
  }

  return { skipped, reason }
}

function pickFirst(request: PickerRequest, items: UploadItem[]): void {
  const [first] = items

  if (isNil(first) || request.mode.kind !== 'pick') {
    return
  }

  request.mode.onPick(first)
  closeMediaPicker()
}

/**
 * A modal owns paste and drop, so nothing leaks to the generator behind it.
 */
function isDialogOpen(): boolean {
  if (typeof window === 'undefined') {
    return false
  }

  return !isNil(document.querySelector('[role="dialog"], [role="alertdialog"]'))
}

/**
 * Routes uploads into the open picker request instead of the generator tab.
 */
export function routeUploads(items: UploadItem[]): void {
  const request = useMediaPickerStore.getState().request

  if (isNil(request)) {
    if (isDialogOpen()) {
      return
    }

    route(items)

    return
  }

  if (request.mode.kind === 'pick') {
    pickFirst(request, items)

    return
  }

  const added = applyAdd(request.mode, items)

  revalidateUploads()

  if (added.skipped > 0) {
    reportSkipped({ count: added.skipped, reason: added.reason ?? 'unsupported file' })
  }
}

/**
 * Filters by the open picker or active tab, uploads the accepted files and routes the result.
 */
export async function routeFiles(files: File[]): Promise<void> {
  if (isNil(useMediaPickerStore.getState().request) && isDialogOpen()) {
    return
  }

  const { isPicker, kinds, extensions } = ingestTarget()

  const { accepted, skipped } = acceptFiles({ files, kinds, extensions })

  if (isPicker && skipped > 0) {
    reportSkipped({ count: skipped, reason: 'unsupported file' })
  } else if (skipped > 0) {
    const suffix = skipped === 1 ? '' : 's'

    toast(`Skipped ${skipped} unsupported file${suffix}`)
  }

  if (isEmpty(accepted)) {
    return
  }

  try {
    const items = await uploadFiles(accepted)

    routeUploads(items)
  } catch (error) {
    toastError(error)
  }
}

/** Links dropped desktop paths into the open picker or the active tab. */
export async function ingestDroppedPaths(paths: string[]): Promise<void> {
  if (isNil(useMediaPickerStore.getState().request) && isDialogOpen()) {
    return
  }

  const { kinds, extensions } = ingestTarget()

  try {
    const items = await linkDroppedPaths({ paths, kinds, extensions })

    routeUploads(items)
  } catch (error) {
    toastError(error)
  }
}
