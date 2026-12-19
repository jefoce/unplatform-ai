import 'server-only'

import { isEmpty, isNil } from 'lodash-es'

import type { ToolStatus } from '@/core/tools/tool-types'

type ToolEngineEvent = 'spawned' | 'killed' | 'exited'

export interface ToolStatusLog {
  id: string
  role: string
  from: ToolStatus
  to: ToolStatus
  startedAt?: string | null
  error?: string | null
}

export interface ToolEngineLog {
  recordId: string | undefined
  pid: number | undefined
  event: ToolEngineEvent
  code?: number | null
}

const lastStatusAt = new Map<string, number>()

/**
 * One log line per status change, with the time since the last one.
 * Ids and roles only, never media.
 */
export function logToolStatus(log: ToolStatusLog): void {
  const { id, role, from, to, startedAt, error } = log

  if (from === to) {
    return
  }

  const now = Date.now()
  let runningSince = Number.NaN

  // A running record knows its own start, so a cancel survives a process restart.
  if (from === 'running') {
    runningSince = Date.parse(startedAt ?? '')
  }

  let previous = lastStatusAt.get(id) ?? now

  if (Number.isFinite(runningSince)) {
    previous = runningSince
  }

  const elapsed = Math.max(0, now - previous)

  lastStatusAt.set(id, now)

  let reason = ''

  if (to === 'failed' && !isNil(error) && !isEmpty(error)) {
    reason = ` error=${error}`
  }

  console.log(`[tool] ${id} ${role} ${from} to ${to} ${elapsed}${reason}`)
}

/**
 * Engine spawn, kill and exit lines for the tool that owns the process.
 */
export function logToolEngine(log: ToolEngineLog): void {
  const { recordId, pid, event, code } = log

  if (isNil(recordId) || isNil(pid)) {
    return
  }

  if (event === 'exited' && !isNil(code)) {
    console.log(`[tool] ${recordId} engine ${pid} exited ${code}`)

    return
  }

  console.log(`[tool] ${recordId} engine ${pid} ${event}`)
}
