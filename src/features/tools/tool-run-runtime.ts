import type { ToolRecord } from '@/core/schemas/tool-record'
import type { ToolRecordOutcome } from '@/core/tools/tool-types'

interface RecordRuntime {
  progress: number | null
  etaSeconds: number | null
  waitingFor: string | null
  outcome: ToolRecordOutcome | null
}

/** Live fields of the stored tool record behind one run view. */
export function runtimeOf(record: ToolRecord | null): RecordRuntime {
  const storedOutcome = record?.outcome ?? null
  const outcome = storedOutcome === 'unknown' ? null : storedOutcome

  return {
    progress: record?.progress ?? null,
    etaSeconds: record?.etaSeconds ?? null,
    waitingFor: record?.waitingFor ?? null,
    outcome,
  }
}
