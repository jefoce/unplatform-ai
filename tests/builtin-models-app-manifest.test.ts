import { describe, expect, it } from 'vitest'

import { BUILTIN_MODELS } from '@/core/models/builtin-models'

import appManifest from './fixtures/app-manifest.json'

describe('built-in model archives', () => {
  it('matches the published app manifest', () => {
    const published = appManifest.models.map((model) => {
      return { id: model.id, bytes: model.archiveBytes, sha256: model.archiveSha256 }
    })

    const byId = new Map(
      BUILTIN_MODELS.map((model) => {
        return [model.id, model]
      }),
    )

    const actual = published.flatMap((entry) => {
      const model = byId.get(entry.id)

      if (model === undefined) {
        return []
      }

      return [{ id: model.id, bytes: model.archiveBytes, sha256: model.archiveSha256 }]
    })

    expect(actual).toEqual(published)
  })
})
