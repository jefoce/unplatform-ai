import { spawnSync } from 'node:child_process'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

interface ProbeReport {
  onnxVersion: string
  executionProvidersAvailable: string[]
  sessionCreateMs: number
  runMs: number
  inputShape: number[]
  outputShape: number[]
}

const PROBE = path.join(process.cwd(), 'scripts', 'onnx-probe.mjs')

describe('onnx probe', () => {
  it('self-tests the generated model', () => {
    const result = spawnSync(process.execPath, [PROBE, '--self-test'], { encoding: 'utf8' })

    expect(result.status).toBe(0)

    const line = result.stdout.trim().split(/\r?\n/).at(-1) ?? ''
    const report = JSON.parse(line) as ProbeReport

    expect(report.onnxVersion).toMatch(/^\d+\.\d+\.\d+/)
    expect(report.executionProvidersAvailable).toContain('cpu')
    expect(report.sessionCreateMs).toBeGreaterThanOrEqual(0)
    expect(report.runMs).toBeGreaterThanOrEqual(0)
    expect(report.inputShape).toEqual([1, 3, 4, 4])
    expect(report.outputShape).toEqual([1, 3, 4, 4])
  }, 30_000)
})
