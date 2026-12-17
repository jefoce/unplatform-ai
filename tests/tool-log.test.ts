import { randomUUID } from 'node:crypto'

import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type * as ToolsRepo from '@/server/repos/tools'
import { logToolEngine } from '@/server/tool-log'

import { makeTool, openToolsRepo, resetTools } from './helpers/tools-fixture'

let repo: typeof ToolsRepo
let lines: string[]

beforeAll(async () => {
  repo = await openToolsRepo()
})

beforeEach(async () => {
  await resetTools()

  lines = []

  vi.spyOn(console, 'log').mockImplementation((line: string) => {
    lines.push(line)
  })

  return () => {
    vi.restoreAllMocks()
  }
})

describe('tool status log', () => {
  it('logs one line per real status change', async () => {
    const tool = makeTool()

    await repo.saveTool(tool)

    await repo.updateTool(tool.id, (record) => {
      return { ...record, status: 'running' }
    })

    await repo.updateTool(tool.id, (record) => {
      return { ...record, status: 'running' }
    })

    const statusLines = lines.filter((line) => {
      return line.startsWith(`[tool] ${tool.id} `)
    })

    expect(statusLines).toHaveLength(1)

    expect(statusLines[0]).toMatch(
      new RegExp(`^\\[tool\\] ${tool.id} upscale queued to running \\d+$`),
    )
  })

  it('logs the error message when a run fails', async () => {
    const tool = makeTool()

    await repo.saveTool(tool)

    await repo.updateTool(tool.id, (record) => {
      return { ...record, status: 'running' }
    })

    await repo.updateTool(tool.id, (record) => {
      return { ...record, status: 'failed', error: 'This version no longer exists.' }
    })

    const failed = lines.find((line) => {
      return line.includes(' to failed ')
    })

    expect(failed).toContain('This version no longer exists.')
  })

  it('logs the real running time when a run is cancelled', async () => {
    vi.useFakeTimers()

    try {
      vi.setSystemTime(1000)

      const tool = makeTool({ status: 'running', startedAt: new Date(1000).toISOString() })

      await repo.saveTool(tool)
      vi.setSystemTime(23000)

      await repo.updateTool(tool.id, (record) => {
        return { ...record, status: 'cancelled' }
      })

      expect(lines).toContain(`[tool] ${tool.id} upscale running to cancelled 22000`)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('tool engine log', () => {
  it('logs spawn, kill and exit with the record id and pid', () => {
    const recordId = randomUUID()

    logToolEngine({ recordId, pid: 4321, event: 'spawned' })
    logToolEngine({ recordId, pid: 4321, event: 'killed' })
    logToolEngine({ recordId, pid: 4321, event: 'exited', code: 0 })
    logToolEngine({ recordId, pid: 4321, event: 'exited', code: 9 })

    expect(lines).toEqual([
      `[tool] ${recordId} engine 4321 spawned`,
      `[tool] ${recordId} engine 4321 killed`,
      `[tool] ${recordId} engine 4321 exited 0`,
      `[tool] ${recordId} engine 4321 exited 9`,
    ])
  })

  it('skips a process no tool owns', () => {
    logToolEngine({ recordId: undefined, pid: 4321, event: 'spawned' })

    expect(lines).toEqual([])
  })
})
