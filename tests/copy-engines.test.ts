import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { copyEngines } from '../scripts/copy-engines.mjs'

const roots: string[] = []

async function tempRoot(): Promise<string> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'copy-engines-'))

  roots.push(root)

  return root
}

afterEach(async () => {
  for (const root of roots.splice(0)) {
    await fs.rm(root, { recursive: true, force: true })
  }
})

describe('copyEngines', () => {
  it('copies worker modules under engines and skips source files', async () => {
    const root = await tempRoot()
    const standalone = path.join(root, '.next/standalone')
    const tools = path.join(root, 'src/server/tools')

    await fs.mkdir(standalone, { recursive: true })
    await fs.writeFile(path.join(standalone, 'server.js'), '')
    await fs.mkdir(path.join(tools, 'upscale'), { recursive: true })
    await fs.mkdir(path.join(tools, 'onnx'), { recursive: true })
    await fs.writeFile(path.join(tools, 'upscale/session-worker.mjs'), 'worker')
    await fs.writeFile(path.join(tools, 'upscale/session.ts'), 'source')
    await fs.writeFile(path.join(tools, 'onnx/worker-core.mjs'), 'core')

    const count = await copyEngines(root)

    expect(count).toBe(2)

    await expect(
      fs.readFile(path.join(standalone, 'engines/upscale/session-worker.mjs'), 'utf8'),
    ).resolves.toBe('worker')

    await expect(
      fs.readFile(path.join(standalone, 'engines/onnx/worker-core.mjs'), 'utf8'),
    ).resolves.toBe('core')

    await expect(fs.access(path.join(standalone, 'engines/upscale/session.ts'))).rejects.toThrow()
  })

  it('fails without a standalone build', async () => {
    const root = await tempRoot()

    await expect(copyEngines(root)).rejects.toThrow('Run next build first')
  })
})
