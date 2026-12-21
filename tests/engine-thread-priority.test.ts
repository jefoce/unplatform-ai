import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { spawnEngine } from '../src/server/tools/onnx/engine-process'

const BELOW_NORMAL = os.constants.priority.PRIORITY_BELOW_NORMAL

function parseNice(stat: string): number {
  const close = stat.lastIndexOf(')')

  const fields = stat
    .slice(close + 2)
    .trim()
    .split(/\s+/)

  return Number(fields[16])
}

async function readTaskNices(pid: number): Promise<number[]> {
  const taskRoot = `/proc/${String(pid)}/task`
  const taskIds = await fs.readdir(taskRoot)

  return Promise.all(
    taskIds.map(async (taskId) => {
      const stat = await fs.readFile(path.join(taskRoot, taskId, 'stat'), 'utf8')

      return parseNice(stat)
    }),
  )
}

const roots: string[] = []

afterEach(async () => {
  for (const root of roots.splice(0)) {
    await fs.rm(root, { recursive: true, force: true })
  }
})

describe.skipIf(process.platform !== 'linux')('engine thread priority', () => {
  it('lowers every engine thread before onnx thread pools start', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'cf-engine-nice-'))

    roots.push(root)
    const entry = path.join(root, 'session-worker.mjs')

    const source = `import { Worker } from 'node:worker_threads'

const workerSource = 'setInterval(() => {}, 1000)'
for (let index = 0; index < 3; index += 1) {
  new Worker(workerSource, { eval: true })
}
setInterval(() => {}, 1000)
`

    await fs.writeFile(entry, source)

    const worker = await spawnEngine(entry)
    const pid = worker.pid

    try {
      expect(typeof pid).toBe('number')

      if (pid === undefined) {
        return
      }

      let nices: number[] = []
      const deadline = Date.now() + 5_000

      while (Date.now() < deadline) {
        nices = await readTaskNices(pid).catch(() => {
          return []
        })

        if (nices.length >= 4) {
          break
        }

        await new Promise((resolve) => {
          setTimeout(resolve, 50)
        })
      }

      expect(nices.length).toBeGreaterThanOrEqual(4)

      expect(
        nices.every((nice) => {
          return nice >= BELOW_NORMAL
        }),
      ).toBe(true)
    } finally {
      await worker.terminate().catch(() => {
        return null
      })
    }
  })
})
