import { describe, expect, it } from 'vitest'

import type { EditVersionStatus } from '../src/core/edits/edit-stack-types'
import { editStackSummary } from '../src/core/edits/stack-summary'
import { editDeleteRules, removeEditVersion } from '../src/core/edits/version-delete'
import {
  addEditVersion,
  flattenVersionTree,
  parentChain,
  setEditCover,
  versionDepth,
} from '../src/core/edits/version-tree'
import type { EditStack, EditVersion } from '../src/core/schemas/edit-stack'

interface VersionParams {
  id: string
  parentId: string | null
  createdAt: string
  label?: string
  status?: EditVersionStatus
  generationId?: string
  hidden?: boolean
}

function version(params: VersionParams): EditVersion {
  const { id, parentId, createdAt, label = 'Upscale 4x', status = 'completed' } = params

  const entry: EditVersion = {
    id,
    parentId,
    toolId: 'upscale',
    file: `edits/record-1/${id}.png`,
    width: 1024,
    height: 1024,
    hasAlpha: false,
    label,
    createdAt,
    status,
  }

  if (params.hidden === true) {
    entry.hidden = true
  }

  if (params.generationId !== undefined) {
    entry.generationId = params.generationId
  }

  return entry
}

function stackWith(versions: EditVersion[]): EditStack {
  return { recordId: 'record-1', coverId: versions[0]?.id ?? '', versions }
}

const root = version({ id: 'v1', parentId: null, createdAt: '2026-01-01', label: 'Original' })

describe('edit version tree', () => {
  it('numbers visible versions only when hidden ones sit between', () => {
    const hidden = version({ id: 'v2', parentId: 'v1', createdAt: '2026-01-02' })
    const visible = version({ id: 'v3', parentId: 'v1', createdAt: '2026-01-03' })

    hidden.hidden = true

    const rows = flattenVersionTree([root, hidden, visible])

    expect(
      rows.map((row) => {
        return row.version.id
      }),
    ).toEqual(['v1', 'v3'])

    expect(
      rows.map((row) => {
        return row.number
      }),
    ).toEqual([1, 2])

    expect(
      editStackSummary({
        recordId: 'record-1',
        coverId: visible.id,
        versions: [root, hidden, visible],
      }).count,
    ).toBe(2)
  })

  it('pins the original first and numbers the flat strip in order', () => {
    const second = version({ id: 'v2', parentId: 'v1', createdAt: '2026-01-02' })
    const third = version({ id: 'v3', parentId: 'v2', createdAt: '2026-01-03' })

    const rows = flattenVersionTree([third, second, root])

    expect(
      rows.map((row) => {
        return row.version.id
      }),
    ).toEqual(['v1', 'v2', 'v3'])

    expect(
      rows.map((row) => {
        return row.label
      }),
    ).toEqual(['V1 · Original', 'V2 · Upscale 4x', 'V3 · Upscale 4x'])

    expect(
      rows.map((row) => {
        return row.fromNumber
      }),
    ).toEqual([null, null, null])
  })

  it('notes the parent version only when it is not the row before', () => {
    const second = version({ id: 'v2', parentId: 'v1', createdAt: '2026-01-02' })
    const third = version({ id: 'v3', parentId: 'v2', createdAt: '2026-01-03' })
    const branch = version({ id: 'v4', parentId: 'v2', createdAt: '2026-01-04' })
    const fromRoot = version({ id: 'v5', parentId: 'v1', createdAt: '2026-01-05' })

    const rows = flattenVersionTree([root, second, third, branch, fromRoot])

    expect(
      rows.map((row) => {
        return row.version.id
      }),
    ).toEqual(['v1', 'v2', 'v3', 'v4', 'v5'])

    expect(
      rows.map((row) => {
        return row.fromNumber
      }),
    ).toEqual([null, null, null, 2, 1])
  })

  it('follows a branch parent chain', () => {
    const child = version({ id: 'v2', parentId: 'v1', createdAt: '2026-01-02' })
    const grandchild = version({ id: 'v3', parentId: 'v2', createdAt: '2026-01-03' })
    const versions = [root, child, grandchild]

    expect(
      parentChain(versions, 'v3').map((entry) => {
        return entry.id
      }),
    ).toEqual(['v1', 'v2', 'v3'])

    expect(versionDepth(versions, 'v3')).toBe(3)
    expect(versionDepth(versions, 'missing')).toBe(0)
  })
})

describe('edit cover rules', () => {
  it('gives a successful run the cover and leaves a failed run alone', () => {
    const stack = stackWith([root])

    const failed = version({
      id: 'v2',
      parentId: 'v1',
      createdAt: '2026-01-02',
      status: 'failed',
    })

    const afterFailed = addEditVersion(stack, failed)

    expect(afterFailed.coverId).toBe('v1')

    const completed = version({ id: 'v3', parentId: 'v1', createdAt: '2026-01-03' })
    const afterCompleted = addEditVersion(afterFailed, completed)

    expect(afterCompleted.coverId).toBe('v3')
    expect(afterCompleted.versions).toHaveLength(3)
  })

  it('lets any completed row be cover including the original', () => {
    const child = version({ id: 'v2', parentId: 'v1', createdAt: '2026-01-02' })
    const stack = { recordId: 'record-1', coverId: 'v2', versions: [root, child] }

    expect(setEditCover(stack, 'v1')?.coverId).toBe('v1')
    expect(setEditCover(stack, 'missing')).toBeNull()
  })

  it('refuses a failed row as cover', () => {
    const failed = version({
      id: 'v2',
      parentId: 'v1',
      createdAt: '2026-01-02',
      status: 'failed',
    })

    const stack = stackWith([root, failed])

    expect(setEditCover(stack, 'v2')).toBeNull()
  })
})

describe('edit delete rules', () => {
  it('keeps the original and confirms a row with children', () => {
    const child = version({ id: 'v2', parentId: 'v1', createdAt: '2026-01-02' })
    const grandchild = version({ id: 'v3', parentId: 'v2', createdAt: '2026-01-03' })
    const stack = stackWith([root, child, grandchild])

    expect(editDeleteRules(stack, 'v1')).toEqual({
      canDelete: false,
      requiresConfirm: true,
      childCount: 1,
    })

    expect(editDeleteRules(stack, 'v2')).toEqual({
      canDelete: true,
      requiresConfirm: true,
      childCount: 1,
    })

    expect(editDeleteRules(stack, 'v3')).toEqual({
      canDelete: true,
      requiresConfirm: false,
      childCount: 0,
    })

    expect(editDeleteRules(stack, 'missing').canDelete).toBe(false)
  })

  it('reparents children and moves the cover when a branch row goes', () => {
    const child = version({ id: 'v2', parentId: 'v1', createdAt: '2026-01-02' })
    const grandchild = version({ id: 'v3', parentId: 'v2', createdAt: '2026-01-03' })
    const stack = { recordId: 'record-1', coverId: 'v2', versions: [root, child, grandchild] }

    const next = removeEditVersion(stack, 'v2')

    expect(next).not.toBeNull()

    expect(
      next?.versions.map((entry) => {
        return entry.id
      }),
    ).toEqual(['v1', 'v3'])

    expect(
      next?.versions.find((entry) => {
        return entry.id === 'v3'
      })?.parentId,
    ).toBe('v1')

    expect(next?.coverId).toBe('v1')
    expect(removeEditVersion(stack, 'v1')).toBeNull()
  })

  it('summarizes the strip for the record file', () => {
    const child = version({ id: 'v2', parentId: 'v1', createdAt: '2026-01-02' })
    const stack = { recordId: 'record-1', coverId: 'v2', versions: [root, child] }

    expect(editStackSummary(stack)).toEqual({
      count: 2,
      coverId: 'v2',
      hasAlpha: false,
      lastVersionAt: '2026-01-02',
    })
  })
})
