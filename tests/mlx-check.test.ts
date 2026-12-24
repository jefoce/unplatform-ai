import { describe, expect, it } from 'vitest'

import { checkRepo } from '@/core/mlx/check-repo'
import { MLX_CHECK_RESULTS, MLX_REFUSALS } from '@/core/mlx/check-types'
import { MLX_LAYOUTS, MLX_MODEL_KINDS, MLX_RUNTIMES } from '@/core/mlx/mlx-layouts'
import { RECOMMENDED_MODELS } from '@/core/mlx/recommended-models'
import { withoutSpareFiles } from '@/core/mlx/repo-evidence'
import type { RepoFacts } from '@/core/mlx/repo-facts'
import { parseRepoLink } from '@/core/mlx/repo-link'

const MFLUX_SAVE = { mflux_version: '0.25.0', quantization_level: '4' }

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

  it('accepts an mflux save with the names mflux writes', () => {
    const facts = qwenFacts('modulation.layers.1.weight', MFLUX_SAVE)

    const check = checkRepo({ facts, memoryBytes: 64e9 })

    expect(check.match?.runtime).toBe('mflux')
    // The repo says Apache-2.0, the original model does not.
    expect(check.limits.join()).toContain('qwen-research')

    const tight = checkRepo({ facts, memoryBytes: 7e9 })

    // Too little memory is a warning. The user decides.
    expect(tight.result).toBe('limited')
    expect(tight.limits.join()).toContain('reads the model from the SSD')
    expect(checkRepo({ facts, memoryBytes: 4e9 }).limits.join()).toContain('swap')
  })

  it('ignores a config.json an uploader added to an mflux save', () => {
    const facts = {
      ...qwenFacts('modulation.layers.1.weight', MFLUX_SAVE),
      config: { model_type: 'made-up' },
    }

    expect(checkRepo({ facts, memoryBytes: 64e9 }).refusal).toBeNull()
  })

  it('names what is missing before a repo with terms can be checked fully', () => {
    const paths = [
      ...PATHS,
      'audio_vae/0.safetensors',
      'model_index.json',
      'tokenizer/tokenizer.json',
    ]

    const facts: RepoFacts = {
      ...qwenFacts('x', {}),
      isGated: true,
      headers: [],
      tags: ['mlx', 'base_model:MiniMaxAI/MiniMax-H3'],
      files: paths.map((path) => {
        return { path, bytes: 1e9, sha256: null }
      }),
    }

    const check = checkRepo({ facts, memoryBytes: 64e9 })

    expect(check.result).toBe('limited')
    expect(check.limits.join()).toContain('after you agree to the terms')
    expect(check.limits.join()).toContain('EU')

    expect(checkRepo({ facts: { ...facts, tags: ['mlx'] }, memoryBytes: 64e9 }).refusal).toBe(
      'gated',
    )
  })

  it('refuses the same model saved for another runtime', () => {
    const facts = { ...qwenFacts('modulation.1.weight', {}), libraryName: 'mlx-serve' }
    const check = checkRepo({ facts, memoryBytes: 64e9 })

    expect(check.refusal).toBe('other-layout')
    expect(check.reason).toContain('mlx-serve')
  })

  it('refuses PyTorch weights whatever the tags say', () => {
    const facts = qwenFacts('modulation.layers.1.weight', { format: 'pt' })

    expect(checkRepo({ facts, memoryBytes: 64e9 }).refusal).toBe('not-mlx')
  })
})

describe('mlx repo layouts', () => {
  it('keeps only the distilled transformer the LTX runtime picks', () => {
    const files = [
      'transformer-dev.safetensors',
      'transformer-distilled.safetensors',
      'transformer-distilled-1.1.safetensors',
      'connector.safetensors',
    ].map((path) => {
      return { path, bytes: 1, sha256: null }
    })

    const kept = withoutSpareFiles(files).map((file) => {
      return file.path
    })

    expect(kept).toEqual(['transformer-distilled-1.1.safetensors', 'connector.safetensors'])
  })

  it('has one of three results, and covers every media kind and runtime', () => {
    const facts = { ...qwenFacts('modulation.layers.1.weight', MFLUX_SAVE), files: [] }
    const check = checkRepo({ facts, memoryBytes: 64e9 })

    expect(MLX_CHECK_RESULTS).toContain(check.result)
    expect(MLX_REFUSALS).toContain(check.refusal)

    for (const runtime of MLX_RUNTIMES) {
      expect(
        MLX_LAYOUTS.some((layout) => {
          return layout.runtime === runtime
        }),
      ).toBe(true)
    }

    for (const kind of MLX_MODEL_KINDS) {
      expect(
        MLX_LAYOUTS.some((layout) => {
          return layout.kind === kind
        }),
      ).toBe(true)
    }
  })
})

describe('mlx repos beyond the recommended list', () => {
  it('accepts any mflux save of a model mflux knows', () => {
    const facts = {
      ...qwenFacts('x', MFLUX_SAVE),
      tags: ['mlx', 'base_model:quantized:speridlabs/iris-3b'],
    }

    expect(checkRepo({ facts, memoryBytes: 64e9 }).match?.title).toBe('Iris')

    expect(checkRepo({ facts: { ...facts, tags: ['mlx'] }, memoryBytes: 64e9 }).refusal).toBe(
      'other-layout',
    )
  })

  it('still offers the files of a repo it cannot prove, without pickle files', () => {
    const facts = {
      ...qwenFacts('some.other.weight', {}),
      repoId: 'black-forest-labs/FLUX.2-klein-4B',
      files: ['transformer/a.safetensors', 'model.safetensors', 'vae/b.bin', 'config.json'].map(
        (path) => {
          return { path, bytes: 1, sha256: null }
        },
      ),
    }

    const { fallback } = checkRepo({ facts, memoryBytes: 64e9 })

    expect(fallback?.base).toBe('black-forest-labs/FLUX.2-klein-4B')
    expect(fallback?.files).toHaveLength(2)
  })

  it('pins every recommended model to a commit', () => {
    for (const build of RECOMMENDED_MODELS.flatMap((model) => {
      return model.builds
    })) {
      expect(parseRepoLink(`https://huggingface.co/${build.repoId}`)).not.toBeNull()
      expect(build.revision).toMatch(/^[0-9a-f]{40}$/)
    }
  })
})
