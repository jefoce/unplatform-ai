import { find, isEmpty, isNil, partition, uniqBy } from 'lodash-es'
import { toast } from 'sonner'

import { isNonEmptyString } from '@/core/guards'
import { getPreset } from '@/core/presets'
import type { GeneratorTab } from '@/core/schemas/generation-record'
import type { UploadItem } from '@/core/schemas/upload-item'
import { presetForTab } from '@/core/video-edit/edit-preset'
import { useVideoToolModeStore } from '@/features/generator/panel/video-tool-mode-store'
import { addBlockReason, referenceRoom } from '@/features/generator/reference-rules'
import { useGeneratorStore } from '@/features/generator/store/store'
import { useImageToolModeStore } from '@/features/image-generator/image-tool-mode-store'
import { addImageReferences } from '@/features/image-generator/mask-replace'
import { type PickerRequest, useMediaPickerStore } from '@/features/media-picker/picker/store'
import { toolInputFromUpload } from '@/features/media-picker/tool-input/tool-input-picker'
import { currentWorkspaceTab, type WorkspaceTab } from '@/features/shared/use-workspace-tab'
import { toastError } from '@/lib/notify'

interface SkipReport {
  count: number
  reason: string
}

/** One toast for every file the target refused. */
export function reportSkipped(report: SkipReport): void {
  const { count, reason } = report
  const suffix = count === 1 ? '' : 's'

  toast(`Skipped ${count} file${suffix} (${reason})`)
}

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
  const preset = presetForTab(getPreset(state.presetId), state.tab)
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
 * Where a drop or paste goes, taken when the user did it.
 * An upload can finish after a tab or picker change, and must not follow the user there.
 */
export interface UploadDestination {
  picker: PickerRequest | null
  workspace: WorkspaceTab
  toolKind: string | null
  videoTab: GeneratorTab
}

function toolStoreOf(workspace: WorkspaceTab) {
  const store = workspace === 'image' ? useImageToolModeStore : useVideoToolModeStore

  return store
}

export function uploadDestination(): UploadDestination {
  const workspace = currentWorkspaceTab()

  return {
    picker: useMediaPickerStore.getState().request,
    workspace,
    toolKind: toolStoreOf(workspace).getState().toolKind,
    videoTab: useGeneratorStore.getState().tab,
  }
}

export const KEPT_IN_UPLOADS_TOAST = 'Saved to Uploads. The place you added it to has changed.'

/**
 * A paste or drop in tool mode replaces the tool input, like Replace.
 */
function routeToTool(items: UploadItem[], workspace: WorkspaceTab): void {
  const store = toolStoreOf(workspace)
  const { toolKind, setInput, input: startInput } = store.getState()
  const [first] = items

  if (isNil(first)) {
    return
  }

  const request = nextToolInputRequest(store)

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

/** One image goes to the next free frame, and one audio file becomes the track. */
function routeToFrame(items: UploadItem[]): void {
  const state = useGeneratorStore.getState()
  const preset = getPreset(state.presetId)
  const image = find(items, { kind: 'image' })
  const hasTrack = preset.frames.audio === true
  const track = find(items, { kind: 'audio' })
  const isTrackSet = hasTrack && !isNil(track)

  if (isTrackSet) {
    state.setAudioTrack(track)
  }

  if (isNil(image)) {
    if (!isTrackSet) {
      toast.error('Frames need an image')
    }

    return
  }

  const hasStart = isNonEmptyString(state.frames.start)
  const hasEnd = isNonEmptyString(state.frames.end)
  const isEnd = hasStart && preset.frames.end && !hasEnd
  const slot = isEnd ? 'end' : 'start'

  state.setFrame(slot, image)
}

/**
 * The first video becomes the clip to edit. Images go next to it when the model takes them.
 */
function routeToEdit(items: UploadItem[]): void {
  const [clips, rest] = partition(items, { kind: 'video' })
  const [clip] = clips

  if (!isNil(clip)) {
    useGeneratorStore.getState().setEditSource(clip)
  }

  if (!isEmpty(rest)) {
    addToReferences(rest)
  }
}

/** Attaches uploads to the draft the user dropped them on. */
export function routeToDraft(items: UploadItem[], destination: UploadDestination): void {
  const { workspace, toolKind, videoTab } = destination
  const isToolSame = toolStoreOf(workspace).getState().toolKind === toolKind
  const isTabSame = workspace === 'image' || useGeneratorStore.getState().tab === videoTab

  if (!isToolSame || !isTabSame) {
    toast(KEPT_IN_UPLOADS_TOAST)

    return
  }

  if (!isNil(toolKind)) {
    routeToTool(items, workspace)

    return
  }

  if (workspace === 'image') {
    addImageReferences(items)

    return
  }

  if (videoTab === 'edit') {
    routeToEdit(items)

    return
  }

  if (videoTab === 'references') {
    addToReferences(items)

    return
  }

  routeToFrame(items)
}
