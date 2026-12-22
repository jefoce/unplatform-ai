import { describe, expect, it } from 'vitest'

import { checkRepo } from '@/core/mlx/check-repo'
import { MLX_CHECK_RESULTS, MLX_REFUSALS } from '@/core/mlx/check-types'
import { MLX_LAYOUTS, MLX_MODEL_KINDS } from '@/core/mlx/mlx-layouts'
import type { RepoFacts } from '@/core/mlx/repo-facts'
import { parseRepoLink } from '@/core/mlx/repo-link'

const PATHS = [
  'transformer/0.safetensors',
  'text_encoder/0.safetensors',
  'vae/0.safetensors',
  'processor/tokenizer.json',
]

function qwenFacts(modulation: string, metadata: Record<string, string>): RepoFacts {
  const tensor = { dtype: 'BF16', shape: [4096, 1] }

  return {
    repoId: 'owner/model',
    revision: 'a'.repeat(40),
    libraryName: 'mflux',
    pipelineTag: 'text-to-image',
    tags: ['mlx'],
    isGated: false,
    license: { id: 'apache-2.0', name: null, url: null },
    files: PATHS.map((path) => {
      return { path, bytes: 1e9, sha256: null }
    }),
    config: null,
    modelIndex: { _class_name: 'QwenImage21Pipeline' },
    headers: [
      {
        path: 'transformer/0.safetensors',
        metadata,
        tensors: { [modulation]: tensor, 'txt_in.in_layer.weight': tensor },
      },
    ],
  }
}

describe('mlx repo check', () => {
  it('reads model links and rejects other hosts', () => {
    expect(parseRepoLink('https://huggingface.co/a/b/tree/dev')).toEqual({
      repoId: 'a/b',
      revision: 'dev',
    })

    expect(parseRepoLink('a/b')).toEqual({ repoId: 'a/b', revision: 'main' })
    expect(parseRepoLink('https://huggingface.co.evil.com/a/b')).toBeNull()
    expect(parseRepoLink('https://huggingface.co/datasets/a/b')).toBeNull()
  })

  it('accepts tensor names the engine reads', () => {
    const facts = qwenFacts('modulation.1.weight', {})

    expect(checkRepo({ facts, memoryBytes: 64e9 }).result).toBe('works')
    expect(checkRepo({ facts, memoryBytes: 7e9 }).refusal).toBe('memory')
  })

  it('refuses the same files saved for another runtime', () => {
    const facts = qwenFacts('modulation.layers.1.weight', { mflux_version: '0.24.0' })
    const check = checkRepo({ facts, memoryBytes: 64e9 })

    expect(check.refusal).toBe('other-layout')
    expect(check.reason).toContain('mflux')
  })

  it('refuses PyTorch weights whatever the tags say', () => {
    const facts = qwenFacts('modulation.1.weight', { format: 'pt' })

    expect(checkRepo({ facts, memoryBytes: 64e9 }).refusal).toBe('not-mlx')
  })

  it('has one of three results, and covers every media kind', () => {
    const facts = { ...qwenFacts('modulation.1.weight', {}), files: [] }
    const check = checkRepo({ facts, memoryBytes: 64e9 })

    expect(MLX_CHECK_RESULTS).toContain(check.result)
    expect(MLX_REFUSALS).toContain(check.refusal)

    for (const kind of MLX_MODEL_KINDS) {
      expect(
        MLX_LAYOUTS.some((layout) => {
          return layout.kind === kind
        }),
      ).toBe(true)
    }
  })
})
