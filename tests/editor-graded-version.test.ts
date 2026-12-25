import { beforeEach, expect, it, vi } from 'vitest'

import { NEUTRAL_GRADE } from '@/core/grade/grade'
import { sourceOutput } from '@/server/editor/source-output'

const mocks = vi.hoisted(() => {
  return { stack: vi.fn(), grade: vi.fn() }
})

vi.mock('@/server/repos/edit-stacks', () => {
  return { readEditStack: mocks.stack }
})

vi.mock('@/server/repos/grades', () => {
  return { readVersionGrade: mocks.grade }
})

vi.mock('@/server/repos/uploads', () => {
  return {
    getUpload: () => {
      return { kind: 'video', sourceRecordId: 'item', refVersionId: 'graded' }
    },
  }
})

const SOUND = { original: 'videos/a.mp4', mix: {} }
const PLAIN = { id: 'plain', parentId: null, status: 'completed' }
const GRADED = { id: 'graded', parentId: 'plain', status: 'completed' }

beforeEach(() => {
  mocks.grade.mockResolvedValue(NEUTRAL_GRADE)
  mocks.stack.mockResolvedValue({ versions: [PLAIN, GRADED] })
})

it('offers the picture before the grade', async () => {
  expect(await sourceOutput('uploads/a')).toMatchObject({
    isGraded: true,
    graded: { parentId: 'plain' },
  })
})

it.each([
  ['the graded version', [PLAIN, { ...GRADED, sound: SOUND }]],
  ['its parent', [{ ...PLAIN, sound: SOUND }, GRADED]],
])('offers only the finished file when %s has a mixed sound', async (_name, versions) => {
  mocks.stack.mockResolvedValue({ versions })

  expect(await sourceOutput('uploads/a')).toMatchObject({ isGraded: true, graded: null })
})

it('knows a version no grade belongs to', async () => {
  mocks.grade.mockResolvedValue(null)

  expect(await sourceOutput('uploads/a')).toMatchObject({ isGraded: false, graded: null })
})
