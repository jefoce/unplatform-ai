import { useState } from 'react'
import { isNil } from 'lodash-es'
import { toast } from 'sonner'
import useSWR, { useSWRConfig } from 'swr'

import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { editStackKey, toolsAvailableKey } from '@/lib/api/swr-keys'
import { availableTools } from '@/lib/api/tools'
import { refreshHistoryFeeds } from '@/lib/history-feed-refresh'
import { refreshImages } from '@/lib/image-feed-refresh'
import { toastError } from '@/lib/notify'

import { closeMaskEditor } from './mask-editor-store'
import { startMaskRun, waitForMaskRun } from './use-mask-run'
import type { MaskEditorTarget } from './use-mask-target'

interface UseRunWithParams {
  target: MaskEditorTarget | null
  hasMasks: boolean
}

export interface RunWithState {
  models: ToolAvailabilityEntry[]
  selected: ToolAvailabilityEntry | null
  prompt: string
  isLoading: boolean
  canRun: boolean
  isRunning: boolean
  onPromptChange: (prompt: string) => void
  onSelectModel: (id: string) => void
  onRun: () => void
}

export function maskRunModels(tools: ToolAvailabilityEntry[]): ToolAvailabilityEntry[] {
  return tools.filter((tool) => {
    return tool.engine === 'custom' && tool.maskMax > 0 && tool.kind === 'image'
  })
}

export function toolRunId(tool: ToolAvailabilityEntry): string {
  return `${tool.endpointId ?? ''}:${tool.modelId ?? ''}`
}

export function useRunWith(params: UseRunWithParams): RunWithState {
  const { target, hasMasks } = params
  const { mutate } = useSWRConfig()
  const key = toolsAvailableKey({ kind: 'image' })

  const { data, isLoading } = useSWR(key, () => {
    return availableTools({ kind: 'image' })
  })

  const models = maskRunModels(data ?? [])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [prompt, setPrompt] = useState('')
  const [isRunning, setIsRunning] = useState(false)

  const selected =
    models.find((tool) => {
      return toolRunId(tool) === selectedId
    }) ??
    models[0] ??
    null

  const onPromptChange = (value: string) => {
    setPrompt(value)
  }

  const onSelectModel = (id: string) => {
    setSelectedId(id)
  }

  const onRun = () => {
    if (isNil(target) || isNil(selected) || isRunning) {
      return
    }

    setIsRunning(true)

    void startMaskRun({
      recordId: target.recordId,
      versionId: target.versionId,
      endpointId: selected.endpointId ?? '',
      modelId: selected.modelId ?? '',
      prompt,
    })
      .then(async (started) => {
        const controller = new AbortController()
        const record = await waitForMaskRun({ id: started.id, signal: controller.signal })

        if (record.status !== 'completed') {
          throw new Error(record.error ?? 'Mask run failed')
        }

        await mutate(editStackKey(target.recordId))
        await Promise.all([refreshHistoryFeeds(), refreshImages()])
        toast.success('Run with saved as a new version')
        closeMaskEditor()
      })
      .catch((error: unknown) => {
        toastError(error)
      })
      .finally(() => {
        setIsRunning(false)
      })
  }

  return {
    models,
    selected,
    prompt,
    isLoading,
    canRun: hasMasks && !isNil(target) && !isNil(selected) && !isRunning,
    isRunning,
    onPromptChange,
    onSelectModel,
    onRun,
  }
}
