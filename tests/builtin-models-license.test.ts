import { describe, expect, it } from 'vitest'

import sources from '../scripts/models/sources.json'
import { SPDX_TEXTS } from '../scripts/spdx-texts.mjs'
import { BUILTIN_MODELS } from '../src/core/models/builtin-models'

const NON_COMMERCIAL_LICENSE = /bria-rmbg|non-?commercial|(^|-)nc(-|$)/i
const SPDX_KEYS = Object.keys(SPDX_TEXTS)

interface SourceLicense {
  id: string
  url: string
}

interface SourceModel {
  id: string
  license: SourceLicense
}

const SOURCES: readonly SourceModel[] = sources.models

function spdxKeyOf(id: string): string | undefined {
  return SPDX_KEYS.find((key) => {
    return key.toLowerCase() === id.toLowerCase()
  })
}

function licenseFileKey(url: string): string | undefined {
  const pathname = new URL(url).pathname
  const file = decodeURIComponent(pathname.slice(pathname.lastIndexOf('/') + 1))

  return spdxKeyOf(file.replace(/\.txt$/u, ''))
}

describe('built-in model licenses', () => {
  it('ships no non-commercial model', () => {
    const offenders = BUILTIN_MODELS.filter((model) => {
      return NON_COMMERCIAL_LICENSE.test(model.license)
    })

    expect(offenders).toEqual([])
  })

  it('fetches the license text for each pack SPDX id', () => {
    const offenders = SOURCES.flatMap((model) => {
      if (spdxKeyOf(model.license.id) === licenseFileKey(model.license.url)) {
        return []
      }

      return [`${model.id}: ${model.license.id} fetches ${model.license.url}`]
    })

    expect(offenders).toEqual([])
  })

  it('mirrors each source license id in the builtin list', () => {
    const byId = new Map(
      BUILTIN_MODELS.map((model) => {
        return [model.id, model]
      }),
    )

    const offenders = SOURCES.flatMap((source) => {
      const model = byId.get(source.id)

      if (model === undefined || model.license.toLowerCase() === source.license.id.toLowerCase()) {
        return []
      }

      return [`${source.id}: builtin ${model.license} vs source ${source.license.id}`]
    })

    expect(offenders).toEqual([])
  })
})
