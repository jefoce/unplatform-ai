import { isNil } from 'lodash-es'

import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'

import type { ToolModelDownload } from '../use-tool-model-download'

interface CheckSelectedModelParams {
  selected: ToolAvailabilityEntry | null
  download: ToolModelDownload
  onReady: () => void
}

/**
 * Opens the model dialog when a built-in engine lacks its pack, else onReady.
 */
export function checkSelectedModel(params: CheckSelectedModelParams): void {
  const { selected, download, onReady } = params
  let modelIds: string[] = []

  if (!isNil(selected) && selected.engine === 'builtin') {
    modelIds = [selected.modelId]
  }

  download.check({ modelIds, onReady })
}
