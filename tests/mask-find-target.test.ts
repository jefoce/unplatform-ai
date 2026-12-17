import { describe, expect, it } from 'vitest'

import type { EditStack, EditVersion } from '@/core/schemas/edit-stack'
import { findTarget } from '@/server/tools/mask/attach'
import type { SourceImage } from '@/server/tools/source'

interface Origin {
  name: string
  rootFile: string
  rootToolId: string
}

const ORIGINS: Origin[] = [
  { name: 'normal generation', rootFile: 'images/generation-0.png', rootToolId: 'original' },
  { name: 'mask generation', rootFile: 'edits/card/mask-version.png', rootToolId: 'mask' },
  { name: 'tool result', rootFile: 'edits/card/tool-version.png', rootToolId: 'remove_background' },
  { name: 'upload', rootFile: 'uploads/abc.png', rootToolId: 'original' },
  { name: 'legacy', rootFile: 'images/legacy-0.png', rootToolId: 'original' },
]

interface VersionParams {
  id: string
  parentId: string | null
  toolId: string
  file: string
  label: string
}

function version(params: VersionParams): EditVersion {
  const { id, parentId, toolId, file, label } = params

  return {
    id,
    parentId,
    toolId,
    file,
    label,
    width: 8,
    height: 8,
    hasAlpha: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    status: 'completed',
  }
}

interface StackParams {
  origin: Origin
  childToolId: string
}

function stackOf(params: StackParams): EditStack {
  const { origin, childToolId } = params

  const root = version({
    id: 'root',
    parentId: null,
    toolId: origin.rootToolId,
    file: origin.rootFile,
    label: 'Original',
  })

  const child = version({
    id: 'child',
    parentId: root.id,
    toolId: childToolId,
    file: 'edits/card/child.png',
    label: 'Edit',
  })

  return { recordId: 'card', coverId: child.id, versions: [root, child] }
}

function source(parentVersionId: string | null): SourceImage {
  return {
    recordId: 'card',
    file: '/tmp/card.png',
    ref: 'images/card-0.png',
    width: 8,
    height: 8,
    hasAlpha: false,
    parentVersionId,
  }
}

describe('the mask attach target', () => {
  for (const origin of ORIGINS) {
    it(`finds the picked version for a ${origin.name} record`, () => {
      const stack = stackOf({ origin, childToolId: origin.rootToolId === 'mask' ? 'mask' : 'edit' })

      expect(findTarget({ stack, source: source(null), versionId: 'child' })?.id).toBe('child')
      expect(findTarget({ stack, source: source('child'), versionId: null })?.id).toBe('child')
      expect(findTarget({ stack, source: source('child'), versionId: 'gone' })?.id).toBe('child')
      expect(findTarget({ stack, source: source(null), versionId: null })?.id).toBe('root')
      expect(findTarget({ stack, source: source(null), versionId: 'gone' })?.id).toBe('root')
    })
  }

  it('finds a root that came from a mask result by its id', () => {
    const origin: Origin = {
      name: 'mask generation',
      rootFile: 'edits/card/mask-version.png',
      rootToolId: 'mask',
    }

    const stack = stackOf({ origin, childToolId: 'mask' })

    expect(
      findTarget({
        stack,
        source: source(null),
        versionId: 'root',
      })?.file,
    ).toBe('edits/card/mask-version.png')
  })
})
