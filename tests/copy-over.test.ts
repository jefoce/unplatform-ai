import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeEach, expect, it, vi } from 'vitest'

import type { CopyOverResult } from '@/server/fs/copy-over'

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'upai-copy-over-'))

process.env.STORAGE_ROOT = root

interface AtomicFile {
  flushFile: (file: string) => Promise<void>
  renamePath: (from: string, to: string) => Promise<void>
}

/** What another program does right before or after one step of the swap. */
const hooks = vi.hoisted(() => {
  return { flushed: vi.fn(), beforeRename: vi.fn(), afterRename: vi.fn() }
})

vi.mock('@/server/fs/atomic-file', async (original) => {
  const actual = await original<AtomicFile>()

  return {
    ...actual,
    flushFile: async (file: string) => {
      await actual.flushFile(file)
      await hooks.flushed()
    },
    renamePath: async (from: string, to: string) => {
      await hooks.beforeRename()
      await actual.renamePath(from, to)
      await hooks.afterRename()
    },
  }
})

const { copyOver } = await import('@/server/fs/copy-over')
const { fileStamp } = await import('@/server/fs/file-stamp')

const folder = path.join(root, 'out')
const source = path.join(root, 'render.mp4')
const target = path.join(folder, 'Trip.mp4')
const replaced = path.join(root, 'tmp', 'replaced')

/** Every file of the folder with its content. */
async function contents(): Promise<Record<string, string>> {
  const names = await fs.readdir(folder)

  const entries = await Promise.all(
    names.map(async (name) => {
      return [name, await fs.readFile(path.join(folder, name), 'utf8')] as const
    }),
  )

  return Object.fromEntries(entries)
}

async function replaceFile(): Promise<CopyOverResult> {
  const expected = await fileStamp(target)

  if (!expected) {
    throw new Error('Nothing to replace')
  }

  return copyOver({ source, target, expected })
}

function writeLate(): Promise<void> {
  return fs.writeFile(target, 'other work')
}

async function replace(): Promise<boolean> {
  return (await replaceFile()).isSaved
}

beforeEach(async () => {
  vi.resetAllMocks()
  await fs.rm(folder, { recursive: true, force: true })
  await fs.rm(replaced, { recursive: true, force: true })
  await fs.mkdir(folder, { recursive: true })
  await fs.writeFile(source, 'render')
  await fs.writeFile(target, 'old')
})

afterAll(async () => {
  await fs.rm(root, { recursive: true, force: true })
})

it('replaces the approved file and leaves nothing else behind', async () => {
  expect(await replace()).toBe(true)
  expect(await contents()).toEqual({ 'Trip.mp4': 'render' })
})

it('keeps an edit made while the copy is written to the disk', async () => {
  hooks.flushed.mockImplementation(writeLate)

  expect(await replace()).toBe(false)
  expect(await contents()).toEqual({ 'Trip.mp4': 'other work' })
})

it('keeps an edit made after the last look at the file', async () => {
  hooks.beforeRename.mockImplementationOnce(writeLate)

  expect(await replace()).toBe(false)
  expect(await contents()).toEqual({ 'Trip.mp4': 'other work' })
})

it('keeps a new file that takes the name during the swap, and the old one next to it', async () => {
  hooks.afterRename.mockImplementationOnce(writeLate)

  expect(await replace()).toBe(false)

  const files = await contents()

  expect(files['Trip.mp4']).toBe('other work')
  expect(Object.values(files).toSorted()).toEqual(['old', 'other work'])
})

it('writes the file when the approved one is gone', async () => {
  hooks.flushed.mockImplementation(() => {
    return fs.unlink(target)
  })

  expect(await replace()).toBe(true)
  expect(await contents()).toEqual({ 'Trip.mp4': 'render' })
})

it('keeps what an open program writes to the old file, even at the last moment', async () => {
  const handle = await fs.open(target, 'r+')

  expect(await replace()).toBe(true)
  await handle.write('late', 0)
  await handle.close()

  const kept = await fs.readdir(replaced)

  expect(await contents()).toEqual({ 'Trip.mp4': 'render' })
  expect(await fs.readFile(path.join(replaced, kept[0] ?? ''), 'utf8')).toBe('late')
})

it('keeps only the last few old files', async () => {
  for (let run = 0; run < 5; run += 1) {
    expect(await replace()).toBe(true)
  }

  expect(await fs.readdir(replaced)).toHaveLength(3)
})

it('is saved, also when the old file can not be put away', async () => {
  await fs.mkdir(path.dirname(replaced), { recursive: true })
  await fs.writeFile(replaced, 'in the way')

  expect(await replace()).toBe(true)
  expect(Object.values(await contents()).toSorted()).toEqual(['old', 'render'])
})

it('leaves the old file next to the export when it is on another disk', async () => {
  const handle = await fs.open(target, 'r+')

  // The first rename moves the old file aside, the second one would leave the disk.
  hooks.beforeRename.mockResolvedValueOnce(undefined).mockImplementationOnce(async () => {
    await handle.write('late', 0)
    await handle.sync()

    throw Object.assign(new Error('EXDEV'), { code: 'EXDEV' })
  })

  const { isSaved, keptAt } = await replaceFile()

  await handle.close()

  expect(isSaved).toBe(true)
  expect(await fs.readFile(target, 'utf8')).toBe('render')
  expect(await fs.readFile(keptAt ?? '', 'utf8')).toBe('late')
  expect(path.dirname(keptAt ?? '')).toBe(folder)
})
