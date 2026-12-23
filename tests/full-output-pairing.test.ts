import { describe, expect, it } from 'vitest'

import { fullOutputsByVisibleId, removalIds } from '@/core/edits/full-output'
import { removeEditVersion } from '@/core/edits/version-delete'
import type { EditStack, EditVersion } from '@/core/schemas/edit-stack'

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
    toolId: 'mask',
    file: `edits/record-1/${params.id}.png`,
    width: 1024,
    height: 1024,
    hasAlpha: false,
    label: params.label ?? 'Version',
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

function idsOf(versions: readonly EditVersion[]): string[] {
  return versions.map((entry) => {
    return entry.id
  })
}

const root = version({ id: 'v1', parentId: null, createdAt: '2026-01-01', label: 'Original' })

function twoEdits(versions: EditVersion[]): EditVersion[] {
  const first = version({
    id: 'v2',
    parentId: 'v1',
    createdAt: '2026-01-02',
    generationId: 'gen-1',
  })

  const second = version({
    id: 'v3',
    parentId: 'v1',
    createdAt: '2026-01-03',
    generationId: 'gen-1',
  })

  return [...versions, root, first, second]
}

describe('Mask full output pairing', () => {
  it('pairs each parent-linked Full output with its own edit from one generation', () => {
    const out2 = version({
      id: 'out2',
      parentId: 'v2',
      createdAt: '2026-01-02',
      generationId: 'gen-1',
      hidden: true,
    })

    const out3 = version({
      id: 'out3',
      parentId: 'v3',
      createdAt: '2026-01-03',
      generationId: 'gen-1',
      hidden: true,
    })

    const versions = twoEdits([out2, out3])
    const pairs = fullOutputsByVisibleId(versions)

    expect(pairs.get('v2')?.id).toBe('out2')
    expect(pairs.get('v3')?.id).toBe('out3')
  })

  it('deletes the paired output only and keeps the other edit output', () => {
    const first = version({
      id: 'v2',
      parentId: 'v1',
      createdAt: '2026-01-02',
      generationId: 'gen-1',
    })

    const second = version({
      id: 'v3',
      parentId: 'v1',
      createdAt: '2026-01-03',
      generationId: 'gen-1',
    })

    const out2 = version({
      id: 'out2',
      parentId: 'v2',
      createdAt: '2026-01-02',
      generationId: 'gen-1',
      hidden: true,
    })

    const out3 = version({
      id: 'out3',
      parentId: 'v3',
      createdAt: '2026-01-03',
      generationId: 'gen-1',
      hidden: true,
    })

    const versions = [root, first, second, out2, out3]
    const removed = removeEditVersion(stackWith(versions), 'v2')

    expect(removed).not.toBeNull()
    expect(idsOf(removed?.versions ?? [])).toEqual(['v1', 'v3', 'out3'])

    const next = removeEditVersion(stackWith(versions), 'v3')

    expect(idsOf(next?.versions ?? [])).toEqual(['v1', 'v2', 'out2'])
  })
})

describe('Legacy parent pairing', () => {
  it('removes a legacy hidden parent with its edit and not the other edit output', () => {
    const legacyParent = version({
      id: 'legacy',
      parentId: 'v1',
      createdAt: '2026-01-02',
      generationId: 'gen-1',
      hidden: true,
    })

    const first = version({
      id: 'v2',
      parentId: 'legacy',
      createdAt: '2026-01-02',
      generationId: 'gen-1',
    })

    const second = version({
      id: 'v3',
      parentId: 'v1',
      createdAt: '2026-01-03',
      generationId: 'gen-1',
    })

    const out3 = version({
      id: 'out3',
      parentId: 'v3',
      createdAt: '2026-01-03',
      generationId: 'gen-1',
      hidden: true,
    })

    const versions = [root, legacyParent, first, second, out3]
    const pairs = fullOutputsByVisibleId(versions)

    expect(pairs.get('v2')?.id).toBe('legacy')
    expect(pairs.get('v3')?.id).toBe('out3')

    const ids = removalIds(versions, 'v2')

    expect(ids.has('legacy')).toBe(true)
    expect(ids.has('out3')).toBe(false)

    const removed = removeEditVersion(stackWith(versions), 'v2')

    expect(idsOf(removed?.versions ?? [])).toEqual(['v1', 'v3', 'out3'])
  })
})

describe('Generation fallback pairing', () => {
  it('falls back to a unique generation match for a legacy sibling output', () => {
    const masked = version({
      id: 'v2',
      parentId: 'v1',
      createdAt: '2026-01-02',
      generationId: 'gen-1',
    })

    const legacyOutput = version({
      id: 'out',
      parentId: 'v1',
      createdAt: '2026-01-02',
      generationId: 'gen-1',
      hidden: true,
    })

    const pairs = fullOutputsByVisibleId([root, masked, legacyOutput])

    expect(pairs.get('v2')?.id).toBe('out')
  })

  it('leaves an ambiguous generation match unpaired', () => {
    const out = version({
      id: 'out',
      parentId: 'v1',
      createdAt: '2026-01-02',
      generationId: 'gen-1',
      hidden: true,
    })

    const versions = twoEdits([out])
    const pairs = fullOutputsByVisibleId(versions)

    expect(pairs.size).toBe(0)
    expect(removalIds(versions, 'v2').has('out')).toBe(false)
    expect(removalIds(versions, 'v3').has('out')).toBe(false)
  })
})
