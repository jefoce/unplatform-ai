import { describe, expect, it } from 'vitest'

import { licenseTextFor } from '../scripts/models/package-models.mjs'
import sources from '../scripts/models/sources.json'
import { SPDX_TEXTS } from '../scripts/spdx-texts.mjs'
import { BUILTIN_MODELS } from '../src/core/models/builtin-models'
import { modelLicense } from '../src/core/models/model-schema'

const SPDX_KEYS = Object.keys(SPDX_TEXTS)

const GFPGAN_NOTICE =
  'Faces uses weights under non-commercial terms (NVIDIA StyleGAN2). By downloading you accept them.'

const GFPGAN_LINKS = [
  'https://github.com/TencentARC/GFPGAN/blob/master/LICENSE',
  'https://github.com/NVlabs/stylegan2/blob/master/LICENSE.txt',
]

interface SourceNotice {
  url: string
  file: string
}

interface SourceLicense {
  id: string
  url: string
  notices?: SourceNotice[]
}

interface SourceModel {
  id: string
  license: SourceLicense
}

const SOURCES: readonly SourceModel[] = sources.models

function spdxUrlOf(id: string): string {
  return `https://spdx.org/licenses/${id}.html`
}

function sourceOf(id: string): SourceModel {
  const source = SOURCES.find((model) => {
    return model.id === id
  })

  if (source === undefined) {
    throw new Error(`sources.json has no ${id}`)
  }

  return source
}

describe('built-in model licenses', () => {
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

  it('shows the non-commercial notice on the GFPGAN pack only', () => {
    const withNotice = BUILTIN_MODELS.filter((model) => {
      return model.licenseNotice !== undefined
    }).map((model) => {
      return model.id
    })

    expect(withNotice).toEqual(['gfpgan-1-4'])
  })

  it('states the GFPGAN terms in the dialog and in sources.json', () => {
    const model = BUILTIN_MODELS.find((entry) => {
      return entry.id === 'gfpgan-1-4'
    })

    const source = sourceOf('gfpgan-1-4')

    expect(model?.license).toBe('Apache-2.0')
    expect(model?.licenseNotice?.text).toBe(GFPGAN_NOTICE)
    expect(model?.licenseNotice?.links).toEqual(GFPGAN_LINKS)

    expect(
      source.license.notices?.map((notice) => {
        return notice.url
      }),
    ).toEqual(GFPGAN_LINKS)
  })

  it('writes both upstream texts into the GFPGAN pack LICENSE', async () => {
    const text = await licenseTextFor(sourceOf('gfpgan-1-4'))

    expect(text).toContain('Apache License')
    expect(text).toContain('Tencent is pleased')
    expect(text).toContain('Nvidia Source Code License-NC')
  })
})
