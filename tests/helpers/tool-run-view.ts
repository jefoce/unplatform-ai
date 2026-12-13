import type { ToolStatus } from '@/core/tools/tool-types'
import type { ToolRunView } from '@/features/tools/tool-run-types'

interface ToolRunViewParams {
  status?: ToolStatus
  overrides?: Partial<ToolRunView>
}

/**
 * One strip run view shared by the badge and jobs tests.
 */
export function toolRunView(params: ToolRunViewParams = {}): ToolRunView {
  const { status = 'running', overrides } = params

  return {
    id: 'run-one',
    recordId: 'record-one',
    itemId: 'item-one',
    kind: 'upscale',
    label: 'Upscale',
    status,
    progress: null,
    etaSeconds: null,
    waitingFor: null,
    error: null,
    outcome: null,
    role: 'upscale',
    engine: 'builtin',
    source: { uploadId: 'upload-one' },
    inputs: { scale: 2 },
    binding: null,
    provider: null,
    estimatedUsd: null,
    size: null,
    isDone: false,
    isFailed: false,
    isCancelled: false,
    isInterrupted: false,
    isWaiting: false,
    canCancel: true,
    ...overrides,
  }
}
