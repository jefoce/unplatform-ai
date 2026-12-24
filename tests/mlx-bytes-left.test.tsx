// @vitest-environment jsdom
import fs from 'node:fs/promises'
import path from 'node:path'

import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { bundleOf, bundlePartsOf } from '@/core/mlx/bundles'
import { bytesLeftOf } from '@/core/mlx/bytes-left'
import { loraIdOf } from '@/core/mlx/installed-id'
import type { MlxModelView } from '@/core/mlx/installed-model'
import { MlxBundleModal } from '@/features/settings/MlxBundleModal'
import { spareBytesById } from '@/server/mlx/installed-models'
import { ENGINES_DIR } from '@/server/paths'

import { mlxModelFor } from './helpers/mlx-model'
import { required } from './helpers/required'

const status = vi.hoisted(() => {
  return { spareBytes: {} }
})

vi.mock('@/features/models/use-mlx-status', () => {
  return {
    useMlxStatus: () => {
      return { data: status }
    },
  }
})

const H3 = mlxModelFor('MiniMaxAI/MiniMax-H3')
const BUNDLE = required(bundleOf(H3.base), 'bundle')
const PARTS = bundlePartsOf<MlxModelView>(BUNDLE, [])
const MODELS_DIR = path.join(ENGINES_DIR, 'mlx-models')

function spareOf(parts: typeof PARTS): Record<string, number> {
  return Object.fromEntries(
    parts.map(({ pinned }) => {
      return [loraIdOf(pinned.repoId, pinned.path), pinned.bytes]
    }),
  )
}

function showModal(): void {
  const model = { ...H3, state: 'installed' } as unknown as MlxModelView

  render(
    <MlxBundleModal
      model={model}
      bundle={BUNDLE}
      parts={PARTS}
      onClose={vi.fn()}
      onRun={vi.fn()}
    />,
  )
}

afterEach(() => {
  cleanup()
  status.spareBytes = {}
})

describe('files that are already on this Mac', () => {
  it('counts a half download, and never less than nothing', () => {
    expect(bytesLeftOf({ id: 'a', bytes: 10 }, {})).toBe(10)
    expect(bytesLeftOf({ id: 'a', bytes: 10 }, { a: 4 })).toBe(6)
    expect(bytesLeftOf({ id: 'a', bytes: 10 }, { a: 12 })).toBe(0)
  })

  it('offers to download only the part that is missing', () => {
    status.spareBytes = spareOf(PARTS.slice(0, 2))
    showModal()

    expect(screen.getAllByText('Already on this Mac')).toHaveLength(2)
    expect(screen.getByRole('button', { name: 'Download 147.9 MB and turn on' })).toBeDefined()
  })

  it('still asks for the licenses when nothing is left to download', () => {
    status.spareBytes = spareOf(PARTS)
    showModal()

    expect(screen.getByRole('button', { name: 'Turn on' })).toHaveProperty('disabled', true)
    expect(screen.getByText('I have read the licenses')).toBeDefined()
  })

  it('finds files of models that are not in the list', async () => {
    const files = path.join(MODELS_DIR, 'prepared', 'files', 'deep')
    const listed = path.join(MODELS_DIR, 'listed')

    await fs.mkdir(files, { recursive: true })
    await fs.mkdir(path.join(listed, 'files'), { recursive: true })
    await fs.writeFile(path.join(files, 'a.safetensors.part'), 'abcd')
    await fs.writeFile(path.join(listed, 'files', 'a'), 'abcd')
    await fs.writeFile(path.join(listed, 'model.json'), '{}')

    expect(await spareBytesById()).toEqual({ prepared: 4 })
  })
})
