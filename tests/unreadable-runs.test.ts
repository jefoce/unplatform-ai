import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import sharp from 'sharp'
import { beforeAll, describe, expect, it, vi } from 'vitest'

import { failReads } from './helpers/disk-fault'
import { imageRecord } from './helpers/image-record'
import { makeTool } from './helpers/tools-fixture'

const ROOT = path.join(os.tmpdir(), `cf-unreadable-runs-${process.pid}-${Date.now()}`)

process.env.STORAGE_ROOT = ROOT

vi.mock('node:fs/promises', async (original) => {
  const { faultyFs } = await import('./helpers/disk-fault')

  return faultyFs(original)
})

const { sweepStaleToolRecords } = await import('@/server/jobs/tool-retention')
const { getTool, saveTool } = await import('@/server/repos/tools')
const { mockMaskRunOutputs } = await import('@/server/tools/mask/run')
const { writeRunOutputs } = await import('@/server/jobs/tool-run-store')
const { readEditStack } = await import('@/server/repos/edit-stacks')
const images = await import('@/server/repos/images')

beforeAll(async () => {
  for (const name of ['videos', 'images', 'uploads', 'edits', 'tools', 'tmp', 'data']) {
    await fs.mkdir(path.join(ROOT, name), { recursive: true })
  }
})

let shade = 0

function png(): Promise<Buffer> {
  shade += 1

  return sharp({
    create: { width: 8, height: 8, channels: 3, background: { r: shade, g: 2, b: 3 } },
  })
    .png()
    .toBuffer()
}

async function gradeRun() {
  const record = await images.saveImage(
    imageRecord({
      id: randomUUID(),
      status: 'completed',
      outputs: [
        {
          id: randomUUID(),
          index: 0,
          status: 'saved',
          file: 'source.png',
          mediaType: 'image/png',
          width: 8,
          height: 8,
          bytes: 1,
          favorite: false,
          seed: null,
        },
      ],
    }),
  )

  await fs.writeFile(path.join(ROOT, 'images', 'source.png'), await png())

  const tool = makeTool({
    id: randomUUID(),
    source: { recordKind: 'image', recordId: record.id },
    fromVersionId: null,
  })

  const data = await png()

  const write = () => {
    return writeRunOutputs({
      record: tool,
      outputs: [{ kind: 'image', data, ext: 'png', width: 8, height: 8, hasAlpha: false }],
      signal: new AbortController().signal,
    })
  }

  return { recordId: record.id, write }
}

async function versionCount(recordId: string): Promise<number> {
  return (await readEditStack(recordId))?.versions.length ?? 0
}

describe('one tool result saved twice', () => {
  it('stays one version when the version list fails to read once', async () => {
    const { recordId, write } = await gradeRun()

    await write()
    await failReads({ file: `${recordId}${path.sep}stack.json`, count: 1 }, write)

    expect(await versionCount(recordId)).toBe(2)
  })

  it('stops while the list cannot be read, and stays one version after', async () => {
    const { recordId, write } = await gradeRun()

    await write()

    await failReads({ file: `${recordId}${path.sep}stack.json` }, async () => {
      await expect(write()).rejects.toThrow('Unreadable json')
    })

    await write()

    expect(await versionCount(recordId)).toBe(2)
  })

  it('stays one version when both writes run at once', async () => {
    const { recordId, write } = await gradeRun()

    await Promise.all([write(), write()])

    expect(await versionCount(recordId)).toBe(2)
  })
})

describe('a version list that cannot be read', () => {
  it('is not replaced by a mask run', async () => {
    const { recordId, write } = await gradeRun()

    await write()

    const file = path.join(ROOT, 'edits', recordId, 'stack.json')
    const before = await fs.readFile(file, 'utf8')

    const run = makeTool({
      id: randomUUID(),
      source: { recordKind: 'image', recordId },
      fromVersionId: null,
    })

    // The two reads that find the picture work, the one before the write does not.
    await failReads({ file: `${recordId}${path.sep}stack.json`, skip: 2 }, async () => {
      await expect(mockMaskRunOutputs(run, new AbortController().signal)).rejects.toThrow(
        'Unreadable json',
      )
    })

    expect(await fs.readFile(file, 'utf8')).toBe(before)
  })

  it('keeps an old failed run that may still be named in it', async () => {
    const { recordId, write } = await gradeRun()

    await write()

    const run = await saveTool(
      makeTool({
        id: randomUUID(),
        status: 'failed',
        outputs: [],
        source: { recordKind: 'image', recordId },
      }),
    )

    const later = Date.now() + 365 * 86_400_000

    await failReads({ file: `${recordId}${path.sep}stack.json` }, () => {
      return sweepStaleToolRecords(later)
    })

    expect(await getTool(run.id)).not.toBeNull()

    await sweepStaleToolRecords(later)

    expect(await getTool(run.id)).toBeNull()
  })
})
