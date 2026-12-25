import { execFile } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'

import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest'

import { NEUTRAL_GRADE } from '@/core/grade/grade'
import { ffmpegPath } from '@/server/media/ffmpeg-path'

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'upai-graded-version-'))

process.env.STORAGE_ROOT = root

const mocks = vi.hoisted(() => {
  return { stack: vi.fn(), grade: vi.fn(), upload: vi.fn() }
})

vi.mock('@/server/repos/edit-stacks', () => {
  return { readEditStack: mocks.stack }
})

vi.mock('@/server/repos/grades', () => {
  return { readVersionGrade: mocks.grade }
})

vi.mock('@/server/repos/uploads', async (original) => {
  return { ...(await original<object>()), getUpload: mocks.upload }
})

vi.mock('@/server/editor/projects', () => {
  return {
    sourcePath: async (ref: string) => {
      return path.join(root, ref)
    },
  }
})

const { sourceOutput } = await import('@/server/editor/source-output')

function ffmpeg(args: string[]): Promise<unknown> {
  return promisify(execFile)(ffmpegPath(), ['-loglevel', 'error', ...args])
}

async function clipWithTone(name: string, tone: string): Promise<void> {
  await ffmpeg([
    ...['-f', 'lavfi', '-i', 'testsrc2=s=64x64:d=1', '-f', 'lavfi', '-i', tone],
    ...['-c:v', 'libx264', '-c:a', 'aac', '-shortest', path.join(root, name)],
  ])
}

/** Another picture with the sound copied, which is what the Grade tool makes. */
async function graded(from: string, name: string): Promise<void> {
  await ffmpeg([
    ...['-i', path.join(root, from), '-vf', 'hflip', '-c:v', 'libx264', '-c:a', 'copy'],
    path.join(root, name),
  ])
}

function useFiles(parent: string, child: string): void {
  mocks.stack.mockResolvedValue({
    versions: [
      { id: 'plain', parentId: null, status: 'completed', file: parent },
      { id: 'graded', parentId: 'plain', status: 'completed', file: child },
    ],
  })
}

beforeAll(async () => {
  await clipWithTone('plain.mp4', 'sine=f=440:d=1')
  await clipWithTone('mixed.mp4', 'sine=f=440:d=1,volume=0.5')
  await clipWithTone('left.mp4', 'sine=f=440:d=1,pan=stereo|c0=c0|c1=0*c0')
  await clipWithTone('right.mp4', 'sine=f=440:d=1,pan=stereo|c0=0*c0|c1=c0')
  await graded('plain.mp4', 'graded.mov')
  await graded('mixed.mp4', 'graded-mixed.mp4')
})

beforeEach(() => {
  mocks.grade.mockResolvedValue(NEUTRAL_GRADE)
  mocks.upload.mockReturnValue({ kind: 'video', sourceRecordId: 'item', refVersionId: 'graded' })
})

afterAll(async () => {
  await fs.rm(root, { recursive: true, force: true })
})

it.each([
  ['nothing was mixed', 'plain.mp4', 'graded.mov'],
  ['the mix came before the grade', 'mixed.mp4', 'graded-mixed.mp4'],
])('offers the picture before the grade when %s', async (_name, parent, child) => {
  useFiles(parent, child)

  expect(await sourceOutput('uploads/a')).toMatchObject({
    isGraded: true,
    graded: { parentId: 'plain' },
  })
})

it.each([
  ['its own sound was mixed', 'plain.mp4', 'graded-mixed.mp4'],
  ['the mix of its parent was reset after the grade', 'plain.mp4', 'graded-mixed.mp4'],
  ['its parent was mixed after the grade', 'mixed.mp4', 'graded.mov'],
  ['its sound is on the other side', 'left.mp4', 'right.mp4'],
  ['a file can not be read', 'gone.mp4', 'graded.mov'],
])('offers only the finished file when %s', async (_name, parent, child) => {
  useFiles(parent, child)

  expect(await sourceOutput('uploads/a')).toMatchObject({ isGraded: true, graded: null })
})

it('asks for no sound of a picture', async () => {
  mocks.upload.mockReturnValue({ kind: 'image', sourceRecordId: 'item', refVersionId: 'graded' })
  useFiles('a.png', 'b.png')

  expect(await sourceOutput('uploads/a')).toMatchObject({ graded: { parentId: 'plain' } })
})

it('knows a version no grade belongs to', async () => {
  useFiles('plain.mp4', 'graded.mov')
  mocks.grade.mockResolvedValue(null)

  expect(await sourceOutput('uploads/a')).toMatchObject({ isGraded: false, graded: null })
})
