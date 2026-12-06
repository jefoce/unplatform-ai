import { describe, expect, it } from 'vitest'

import sources from '../scripts/models/sources.json'
import { SPDX_TEXTS } from '../scripts/spdx-texts.mjs'
import { BUILTIN_MODELS } from '../src/core/models/builtin-models'
import { modelLicense } from '../src/core/models/model-schema'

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

function spdxUrlOf(id: string): string {
  return `https://spdx.org/licenses/${id}.html`
}

describe('built-in model licenses', () => {
  it('ships no non-commercial model', () => {
    const offenders = BUILTIN_MODELS.filter((model) => {
      return NON_COMMERCIAL_LICENSE.test(model.license)
    })

    expect(offenders).toEqual([])
  })

  it('uses an exact SPDX id in every source and builtin row', () => {
    const offenders = [
      ...SOURCES.map((model) => {
        return `${model.id}: ${model.license.id}`
      }),
      ...BUILTIN_MODELS.map((model) => {
        return `${model.id}: ${model.license}`
      }),
    ].filter((line) => {
      const id = line.slice(line.indexOf(': ') + 2)

      return !SPDX_KEYS.includes(id)
    })

    expect(offenders).toEqual([])
  })

  it('links each source license to its SPDX page', () => {
    const offenders = SOURCES.flatMap((model) => {
      if (model.license.url === spdxUrlOf(model.license.id)) {
        return []
      }

      return [`${model.id}: ${model.license.url}`]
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

      if (model === undefined || model.license === source.license.id) {
        return []
      }

      return [`${source.id}: builtin ${model.license} vs source ${source.license.id}`]
    })

    expect(offenders).toEqual([])
  })

  it('normalizes an old lower-case license id', () => {
    expect(modelLicense('mit')).toEqual({ id: 'MIT', url: spdxUrlOf('MIT') })

    expect(modelLicense('apache-2.0')).toEqual({
      id: 'Apache-2.0',
      url: spdxUrlOf('Apache-2.0'),
    })

    expect(modelLicense('BSD-3-Clause').id).toBe('BSD-3-Clause')
  })
})
