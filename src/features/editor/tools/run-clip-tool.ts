import { isNil } from 'lodash-es'
import { toast } from 'sonner'

import { swapSource } from '@/core/editor/source-edits'
import type { EditorClip } from '@/core/editor/types'
import type { UploadItem } from '@/core/schemas/upload-item'
import { toolInputsWithSource } from '@/core/tools/normalize-tool-inputs'
import type { ToolKind } from '@/core/tools/tool-kind'
import { buildToolOptions } from '@/core/tools/tool-option-request'
import { toolEngineKey } from '@/core/tools/tool-option-specs'
import { toolErrorText } from '@/core/tools/tool-types'
import { startToolBarRun } from '@/features/generator/generate/tool-bar-run'
import { sourceBinding } from '@/features/shared/tool-bar-body'
import { rememberToolEngine } from '@/features/shared/tool-engines'
import { cancelToolRun } from '@/features/tools/tool-run-status'
import { trackToolRun } from '@/features/tools/tool-run-track'
import { fetchEditorSource } from '@/lib/api/editor'
import { getImage } from '@/lib/api/images'
import { toastError } from '@/lib/notify'

import { useEditorStore } from '../editor-store'
import { openProjectId } from '../new-items'
import { outputUpload } from '../output-upload'
import { clipRunKey, useClipRunStore, useClipToolModeStore } from './clip-tool-store'

const UPLOAD_PREFIX = 'uploads/'

export type ToolClipKind = 'video' | 'image'

export interface ToolClip extends EditorClip {
  kind: ToolClipKind
}

/** Tools work on pictures. Titles and sound have none to give. */
export function isToolClip(clip: EditorClip | null): clip is ToolClip {
  return clip?.kind === 'video' || clip?.kind === 'image'
}

/** The run saved a new History item. The timeline reads uploads, so it becomes one. */
async function resultUpload(recordId: string, kind: ToolClipKind): Promise<UploadItem> {
  if (kind === 'video') {
    return outputUpload({ recordKind: 'video', recordId, outputId: null, versionId: null })
  }

  const [output] = (await getImage(recordId)).outputs

  if (isNil(output)) {
    throw new Error('The tool returned no picture')
  }

  return outputUpload({ recordKind: 'image', recordId, outputId: output.id, versionId: null })
}

async function startRun(clip: ToolClip, kind: ToolKind): Promise<string | null> {
  const { inputs, source, optionValuesBySource } = useClipToolModeStore.getState()

  if (isNil(inputs)) {
    return null
  }

  const engine = source?.engine === 'custom' ? 'custom' : 'builtin'
  const runInputs = toolInputsWithSource(inputs, source)
  const extraValues = optionValuesBySource[toolEngineKey(source)]

  const { record } = await startToolBarRun({
    kind,
    media: clip.kind,
    source: { uploadId: clip.sourceRef.slice(UPLOAD_PREFIX.length) },
    fromVersionId: null,
    inputs: runInputs,
    engine,
    binding: sourceBinding(source),
    toolOptions: buildToolOptions({ kind, source, inputs: runInputs, extraValues }),
  })

  rememberToolEngine(kind, engine)

  return record.id
}

/** An edit in the middle of a drag would pull the clip out of the hand. */
function dragEnd(): Promise<void> {
  return new Promise((resolve) => {
    if (isNil(useEditorStore.getState().base)) {
      resolve()

      return
    }

    const stop = useEditorStore.subscribe((state) => {
      if (isNil(state.base)) {
        stop()
        resolve()
      }
    })
  })
}

interface FinishRunParams {
  clip: ToolClip

  /** Project the tool was started in. */
  projectId: string
  runId: string
}

/**
 * A tool can take minutes, and its progress shows on the clip in the meantime. So the result
 * also arrives in a project that was left and opened again, as long as the clip still shows
 * the file the tool worked on.
 */
async function finishRun(params: FinishRunParams): Promise<void> {
  const { clip, projectId, runId } = params
  const record = await trackToolRun(runId).onComplete()

  if (record.status === 'cancelled') {
    return
  }

  if (record.status !== 'completed') {
    throw new Error(toolErrorText(record.error))
  }

  const upload = await resultUpload(runId, clip.kind)
  const toRef = `${UPLOAD_PREFIX}${upload.id}`
  const info = await fetchEditorSource(toRef)

  await dragEnd()

  const before = useEditorStore.getState().project

  useEditorStore.getState().edit((project) => {
    if (project.id !== projectId) {
      return project
    }

    return swapSource({ project, clipId: clip.id, fromRef: clip.sourceRef, toRef, info })
  })

  // The clip was removed or changed, or another project is open.
  if (useEditorStore.getState().project === before) {
    toast.info('The clip has changed. The result is in History')

    return
  }

  toast.success('Saved to History as a new item')
}

/**
 * Runs the picked tool on a clip. The result takes the place of its source, as one undo step.
 * A clip has one tool at a time, or an older result could end up on top of a newer one.
 */
export async function runClipTool(clip: ToolClip, kind: ToolKind): Promise<void> {
  const projectId = openProjectId()

  if (isNil(projectId)) {
    return
  }

  const { reserve, setRun, release } = useClipRunStore.getState()
  const key = clipRunKey(projectId, clip.id)

  if (!reserve(key)) {
    return
  }

  try {
    const runId = await startRun(clip, kind)

    if (isNil(runId)) {
      return
    }

    setRun(key, { runId })

    // Waits before the cancel goes out, because a cancelled run is gone right after it.
    const waits = [finishRun({ clip, projectId, runId })]

    if (useClipRunStore.getState().runs[key]?.isCancelled === true) {
      waits.push(cancelToolRun(runId))
    }

    await Promise.all(waits)
  } catch (error) {
    toastError(error, 'The tool did not finish')
  } finally {
    release(key)
  }
}
