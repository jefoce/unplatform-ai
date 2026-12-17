'use client'

import { isNil } from 'lodash-es'
import useSWR from 'swr'

import { isOneOf } from '@/core/guards'
import { CLEAN_UP_ENGINES, type CleanUpEngineId } from '@/core/tools/clean-up'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { SYSTEM_CAPABILITIES_KEY } from '@/lib/api/swr-keys'
import { fetchSystemCapabilities } from '@/lib/api/system'

import { DownloadModelsDialog } from '../download-models-dialog'
import type { MaskEditorState } from '../mask/mask-editor-state'
import { toolActivityOwnerOf } from '../tool-activity-store'
import { useToolModelDownload } from '../use-tool-model-download'
import { CleanUpActions } from './clean-up-actions'
import { CleanUpStage } from './clean-up-stage'
import { useCleanUpEngines } from './use-clean-up-engines'
import { useCleanUpPreview } from './use-clean-up-preview'
import { useCleanUpRun } from './use-clean-up-run'

interface CleanUpBodyProps {
  editor: MaskEditorState
}

function previewEngineOf(selected: ToolAvailabilityEntry | null): CleanUpEngineId | null {
  if (isNil(selected) || selected.engine !== 'builtin') {
    return null
  }

  const tier = selected.tier

  if (!isOneOf(CLEAN_UP_ENGINES, tier)) {
    return null
  }

  return tier
}

/**
 * Clean up shell: stage, tools, engine picker and run actions.
 */
export function CleanUpBody(props: CleanUpBodyProps) {
  const { editor } = props
  const engines = useCleanUpEngines(editor.target?.source ?? null)
  const isBuiltin = !isNil(engines.selected) && engines.selected.engine === 'builtin'
  const { data: capabilities } = useSWR(SYSTEM_CAPABILITIES_KEY, fetchSystemCapabilities)
  const isModelRequired = capabilities?.mockTools === false

  const isModelInstalled = !isModelRequired || isNil(engines.selected) || engines.selected.installed

  const download = useToolModelDownload({
    owner: toolActivityOwnerOf({ toolKind: 'clean_up', target: editor.target }),
  })

  const run = useCleanUpRun({
    target: editor.target,
    masks: editor.masks,
    hasContent: editor.hasContent,
    selected: engines.selected,
    download,
  })

  const preview = useCleanUpPreview({
    target: editor.target,
    engine: previewEngineOf(engines.selected),
    isModelInstalled,
    width: editor.width,
    height: editor.height,
    onClearMask: editor.onClear,
    download,
  })

  return (
    <div
      data-clean-up-editor
      data-clean-up-result={preview.hasResult}
      className="flex size-full min-h-0 flex-col gap-2"
    >
      <CleanUpStage editor={editor} preview={preview} isBuiltin={isBuiltin} />
      <CleanUpActions
        editor={editor}
        engines={engines}
        preview={preview}
        run={run}
        download={download}
        isBuiltin={isBuiltin}
      />

      <DownloadModelsDialog
        title="Download Clean up model?"
        models={download.models}
        isOpen={download.isDialogOpen}
        isDownloading={download.isDownloading}
        onOpenChange={download.close}
        onConfirm={download.confirm}
        onCancel={preview.onDownloadCancel}
        onRetryModel={download.retry}
      />
    </div>
  )
}
