import { describe, expect, it, vi } from 'vitest'

import { UpaiModelSchema } from '../src/core/protocol/upai'
import { toolRoleForModel } from '../src/core/tools/tool-types'
import pack from '../src/server/providers/mock/models-core-tools-pack.json'
import { parseEndpointModels } from '../src/server/services/endpoint-models'

function packModel(id: string): Record<string, unknown> {
  const model = pack.data.find((item) => {
    return item.id === id
  })

  if (model === undefined) {
    throw new Error(`Missing pack model ${id}`)
  }

  return model
}

describe('upai restore capability', () => {
  it('parses a restore label without a description', () => {
    const restore = packModel('core-restore')
    const capabilities = restore.capabilities

    if (typeof capabilities !== 'object' || capabilities === null) {
      throw new Error('Expected pack capabilities')
    }

    const parsed = UpaiModelSchema.safeParse({
      ...restore,
      capabilities: { ...capabilities, restore: { label: 'Detail restore (SeedVR2)' } },
    })

    expect(parsed.success).toBe(true)
  })

  it('parses all six tool models and maps Restore to role restore on an image model', () => {
    expect(pack.data).toHaveLength(6)

    const restore = UpaiModelSchema.parse(packModel('core-restore'))

    expect(restore.kind).toBe('image')
    expect(toolRoleForModel(restore)).toBe('restore')
  })
})

describe('upai skipped models', () => {
  it('logs the model id and zod issue path when an invalid model is skipped', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const valid = packModel('core-restore')
    const capabilities = valid.capabilities

    if (typeof capabilities !== 'object' || capabilities === null) {
      throw new Error('Expected pack capabilities')
    }

    const result = parseEndpointModels(
      {
        data: [
          valid,
          {
            ...valid,
            id: 'bad-restore',
            capabilities: { ...capabilities, restore: { label: 42 } },
          },
        ],
      },
      '/api/v1/images/models',
    )

    expect(result.models).toHaveLength(1)

    expect(warn).toHaveBeenCalledWith(
      expect.stringMatching(/^\[upai\] skipped model bad-restore: capabilities\.restore\.label: /),
    )

    warn.mockRestore()
  })
})
