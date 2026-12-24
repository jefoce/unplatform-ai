import { countBy, pickBy } from 'lodash-es'
import { describe, expect, it } from 'vitest'

import { loraIdOf, modelIdOf } from '@/core/mlx/installed-id'
import { MlxInstalledModelSchema } from '@/core/mlx/installed-model'
import { POPULAR_LORAS } from '@/core/mlx/popular-loras'
import { RECOMMENDED_MODELS } from '@/core/mlx/recommended-models'
import { isDownloadable } from '@/core/mlx/repo-files'

function idsOfCatalog(): string[] {
  const loras = POPULAR_LORAS.map((lora) => {
    return loraIdOf(lora.repoId, lora.path)
  })

  const models = RECOMMENDED_MODELS.flatMap((model) => {
    return model.builds.map((build) => {
      return modelIdOf(build.repoId)
    })
  })

  return [...loras, ...models]
}

describe('ids of installed models', () => {
  it('gives every offered model and LoRA its own id', () => {
    const shared = pickBy(countBy(idsOfCatalog()), (count) => {
      return count > 1
    })

    expect(shared).toEqual({})
  })

  it('makes ids the model list accepts, also from long names', () => {
    const { id } = MlxInstalledModelSchema.shape

    for (const value of [...idsOfCatalog(), modelIdOf(`owner/${'a-'.repeat(60)}`)]) {
      expect(id.safeParse(value).success, value).toBe(true)
    }
  })

  it('tells variants apart that differ only at the end', () => {
    const name = 'owner/a-model-with-a-very-long-name-that-goes-on-and-on-for-ever'

    expect(modelIdOf(`${name}-4steps`)).not.toBe(modelIdOf(`${name}-8steps`))
    expect(modelIdOf('Owner/Name.v1-4bit')).toBe('owner-name-v1-4bit')
  })
})

describe('files a download takes', () => {
  it.each([
    'model.safetensors',
    'vae/config.json',
    'LICENSE',
    'LICENSE.md',
    'LICENSE-CODE',
    'NOTICE.txt',
  ])('takes %s', (path) => {
    expect(isDownloadable(path)).toBe(true)
  })

  it.each(['LICENSE_check.py', 'run.py', 'model.gguf', 'model.bin', 'NOTICE.sh', 'README.md'])(
    'leaves out %s',
    (path) => {
      expect(isDownloadable(path)).toBe(false)
    },
  )
})
