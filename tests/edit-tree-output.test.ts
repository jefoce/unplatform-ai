import { describe, expect, it } from 'vitest'

import { editStackSummary } from '../src/core/edits/stack-summary'
import { editDeleteRules, removeEditVersion } from '../src/core/edits/version-delete'
import { flattenVersionTree, versionNumberFor } from '../src/core/edits/version-tree'
import type { EditStack, EditVersion } from '../src/core/schemas/edit-stack'

interface VersionParams {
  id: string
  parentId: string | null
  createdAt: string
  label?: string
  generationId?: string
  hidden?: boolean
}

function version(params: VersionParams): EditVersion {
  const entry: EditVersion = {
    id: params.id,
    parentId: params.parentId,
    toolId: 'upscale',
    file: `edits/record-1/${params.id}.png`,
    width: 1024,
    height: 1024,
    hasAlpha: false,
    label: params.label ?? 'Upscale 4x',
    createdAt: params.createdAt,
    status: 'completed',
  }

  if (params.generationId !== undefined) {
    entry.generationId = params.generationId
  }

  if (params.hidden === true) {
    entry.hidden = true
  }

  return entry
}

function stackWith(versions: EditVersion[]): EditStack {
  return { recordId: 'record-1', coverId: versions[0]?.id ?? '', versions }
}

function rowIds(versions: EditVersion[]): (number | null)[] {
  return flattenVersionTree(versions).map((row) => {
    return row.number
  })
}

const root = version({ id: 'v1', parentId: null, createdAt: '2026-01-01', label: 'Original' })

const masked = version({
  id: 'v2',
  parentId: 'v1',
  createdAt: '2026-01-02',
  label: 'Edit mask',
  generationId: 'gen-1',
})

const newOutput = version({
  id: 'out',
  parentId: 'v2',
  createdAt: '2026-01-02',
  generationId: 'gen-1',
  hidden: true,
  label: 'Raw model output',
})

const legacyOutput = version({
  id: 'out',
  parentId: 'v1',
  createdAt: '2026-01-02',
  generationId: 'gen-1',
  hidden: true,
  label: 'Raw model output',
})

const legacyMask = { ...masked, parentId: 'out' }

describe('mask full output rows', () => {
  it('numbers a new full output right after its Mask edit', () => {
    const rows = flattenVersionTree([root, masked, newOutput])

    expect(
      rows.map((row) => {
        return row.version.id
      }),
    ).toEqual(['v1', 'v2', 'out'])

    expect(rowIds([root, masked, newOutput])).toEqual([1, 2, 3])
    expect(rows[2]?.isChild).toBe(true)
    expect(rows[2]?.label).toBe('V3 · Raw model output')
    expect(rows[1]?.label).toBe('V2 · Edit mask')
    expect(editStackSummary(stackWith([root, masked, newOutput])).count).toBe(3)
  })

  it('maps a legacy parent full output to the same numbered child row', () => {
    const rows = flattenVersionTree([root, legacyOutput, legacyMask])

    expect(
      rows.map((row) => {
        return row.version.id
      }),
    ).toEqual(['v1', 'v2', 'out'])

    expect(rowIds([root, legacyOutput, legacyMask])).toEqual([1, 2, 3])
    expect(rows[1]?.fromNumber).toBeNull()
    expect(rows[2]?.label).toBe('V3 · Raw model output')
  })

  it('maps a legacy sibling full output to the same numbered child row', () => {
    const rows = flattenVersionTree([root, legacyOutput, masked])

    expect(
      rows.map((row) => {
        return row.version.id
      }),
    ).toEqual(['v1', 'v2', 'out'])

    expect(rows[2]?.isChild).toBe(true)
    expect(rows[2]?.number).toBe(3)
  })

  it('numbers the full output in sequence', () => {
    expect(versionNumberFor([root, masked, newOutput], 'out')).toBe(3)
    expect(versionNumberFor([root, masked, newOutput], 'v2')).toBe(2)
  })

  it('names the Raw model output as the parent of a run from it', () => {
    const run = version({ id: 'v3', parentId: 'out', createdAt: '2026-01-03' })
    const rows = flattenVersionTree([root, masked, newOutput, run])

    const runRow = rows.find((row) => {
      return row.version.id === 'v3'
    })

    expect(runRow?.number).toBe(4)
    expect(runRow?.fromNumber).toBe(3)
  })

  it('keeps from V2 on a Mask edit masked after a later version', () => {
    const second = version({ id: 'v2', parentId: 'v1', createdAt: '2026-01-02' })
    const later = version({ id: 'v3', parentId: 'v2', createdAt: '2026-01-03' })

    const output = version({
      id: 'out',
      parentId: 'v2',
      createdAt: '2026-01-04',
      generationId: 'gen-1',
      hidden: true,
      label: 'Raw model output',
    })

    const maskedLater = version({
      id: 'v4',
      parentId: 'out',
      createdAt: '2026-01-05',
      label: 'Edit mask',
      generationId: 'gen-1',
    })

    const rows = flattenVersionTree([root, second, later, output, maskedLater])

    const maskRow = rows.find((row) => {
      return row.version.id === 'v4'
    })

    expect(maskRow?.fromNumber).toBe(2)
  })
})

describe('mask full output delete', () => {
  it('needs a confirm to delete the Mask edit and its full output', () => {
    const stack = stackWith([root, masked, newOutput])
    const rules = editDeleteRules(stack, 'v2')

    expect(rules.canDelete).toBe(true)
    expect(rules.requiresConfirm).toBe(true)
    expect(rules.childCount).toBe(1)
    expect(editDeleteRules(stack, 'out')).toMatchObject({ canDelete: true, requiresConfirm: false })
  })

  it('removes both versions with the Mask edit delete', () => {
    const stack = stackWith([root, masked, newOutput])
    const next = removeEditVersion(stack, 'v2')

    expect(
      next?.versions.map((entry) => {
        return entry.id
      }),
    ).toEqual(['v1'])
  })

  it('removes only the child with the full output delete', () => {
    const stack = stackWith([root, masked, newOutput])
    const next = removeEditVersion(stack, 'out')

    expect(
      next?.versions.map((entry) => {
        return entry.id
      }),
    ).toEqual(['v1', 'v2'])

    expect(next?.coverId).toBe('v1')
  })

  it('removes a legacy parent output and keeps the Mask edit', () => {
    const stack = stackWith([root, legacyOutput, legacyMask])
    const next = removeEditVersion(stack, 'out')

    expect(
      next?.versions.map((entry) => {
        return entry.id
      }),
    ).toEqual(['v1', 'v2'])

    expect(
      next?.versions.find((entry) => {
        return entry.id === 'v2'
      })?.parentId,
    ).toBe('v1')
  })
})
