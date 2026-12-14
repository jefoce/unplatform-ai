import { beforeEach, describe, expect, it, vi } from 'vitest'

const custom = vi.hoisted(() => {
  return {
    clearCustomCatalog: vi.fn(),
    ensureCustomCatalog: vi.fn(),
    findCustomPreset: vi.fn(),
    refreshCustomCatalog: vi.fn(),
  }
})

const tools = vi.hoisted(() => {
  return { listAvailableTools: vi.fn() }
})

vi.mock('@/server/services/model-catalog-custom', () => {
  return custom
})

vi.mock('@/server/services/tool-availability', () => {
  return tools
})

vi.mock('@/server/services/model-catalog-static', () => {
  return {
    STATIC_CATALOG_SOURCE: {
      kind: 'openrouter',
      instanceId: 'openrouter',
      badge: null,
      workflowName: null,
      local: false,
    },
    loadStaticEntries: vi.fn(async () => {
      return { value: [], isOk: true }
    }),
  }
})

vi.mock('@/server/services/endpoint-model-cache', () => {
  return {
    clearEndpointModelCache: vi.fn(),
    toolModelPresetIds: vi.fn(async () => {
      return []
    }),
  }
})

const { getModelCatalog } = await import('@/server/services/model-catalog')

beforeEach(() => {
  custom.ensureCustomCatalog.mockResolvedValue({ entries: [], presets: [] })
  tools.listAvailableTools.mockReset()
  tools.listAvailableTools.mockResolvedValue([])
})

describe('model catalog refresh', () => {
  it('re-reads the tool list on a forced refresh', async () => {
    await getModelCatalog({ isRefreshCustom: true, isForce: true })

    expect(tools.listAvailableTools).toHaveBeenCalledTimes(1)
  })

  it('leaves the tool list alone on a cached read', async () => {
    await getModelCatalog()

    expect(tools.listAvailableTools).not.toHaveBeenCalled()
  })
})
