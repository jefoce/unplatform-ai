import 'server-only'

import type { ToolRecord } from '@/core/schemas/tool-record'

export type ToolOutcome = 'done' | 'requeue'

export type ToolRunner = (id: string, signal: AbortSignal) => Promise<ToolOutcome>

export type ToolCancelOutcome = 'cancelled' | 'unconfirmed' | 'not_active' | 'not_found'

export interface CancelToolOptions {
  reason?: string
  timeoutMs?: number
}

export interface ToolQueueOptions {
  key: string
  load: (id: string) => Promise<ToolRecord | null>
  list: () => Promise<ToolRecord[]>
}

export interface ToolQueue {
  configure(run: ToolRunner | null): void
  start(id: string): Promise<void>
  resume(): Promise<void>
  cancel(id: string, options?: CancelToolOptions): Promise<ToolCancelOutcome>
  stop(): void
  isOwned(id: string): boolean
  isStopped(): boolean
}
