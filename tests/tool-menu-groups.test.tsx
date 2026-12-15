// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import { noop } from 'lodash-es'
import { SWRConfig } from 'swr'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { RESTORE_KINDS } from '@/core/tools/restore'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { RestoreCustomRows } from '@/features/tools/restore-custom-rows'
import { RestoreRows } from '@/features/tools/restore-rows'
import { ToolSourceRows } from '@/features/tools/tool-source-rows'

vi.mock('@/lib/api/models', () => {
  return {
    listBuiltinModels: vi.fn(async () => {
      return []
    }),
  }
})

afterEach(cleanup)

const BUILTIN: ToolAvailabilityEntry = {
  role: 'smooth_motion',
  engine: 'builtin',
  endpointId: null,
  modelId: 'rife',
  title: 'Rife',
  kind: 'video',
  maskMax: 0,
  priceUsd: null,
  tier: 'balanced',
  installed: true,
  minFreeMemoryMb: null,
  sizeBytes: null,
  toolOptions: [],
  restore: null,
  fps: 24,
}

const CUSTOM: ToolAvailabilityEntry = {
  role: 'smooth_motion',
  engine: 'custom',
  endpointId: 'endpoint-one',
  badge: 'CU1',
  modelId: 'custom-smooth',
  title: 'GMFSS Frame Interpolation',
  kind: 'video',
  maskMax: 0,
  priceUsd: 0,
  tier: null,
  installed: true,
  minFreeMemoryMb: null,
  sizeBytes: null,
  toolOptions: [],
  restore: null,
  fps: 48,
}

const CUSTOM_RESTORE: ToolAvailabilityEntry = {
  ...CUSTOM,
  role: 'restore',
  modelId: 'custom-restore',
  title: 'SeedVR2 Detail Restore',
  kind: 'image',
  restore: {
    label: 'Detail Restore',
    description: 'Restore detail and faces.',
  },
  fps: null,
}

function assertCustomRow(badge: string, title: string, detail: string): void {
  const row = screen.getByText(detail).closest('[role="radio"]')

  expect(row).not.toBeNull()
  expect(within(row as HTMLElement).getByText(title)).toBeTruthy()
  expect(within(row as HTMLElement).queryByText(/ComfyUI · /u)).toBeNull()
  expect(row?.querySelector('[data-endpoint-badge]')?.textContent).toBe(badge)
}

describe('tool engine menu groups', () => {
  it('puts ComfyUI rows under their own header with an endpoint badge and status', () => {
    render(
      <ToolSourceRows
        sources={[BUILTIN, CUSTOM]}
        isLoading={false}
        selectedKey={null}
        onSelect={noop}
      />,
    )

    const headings = screen.getAllByText(/^(Built in|ComfyUI)$/u).map((node) => {
      return node.textContent
    })

    expect(headings).toEqual(['Built in', 'ComfyUI'])
    assertCustomRow('CU1', 'GMFSS Frame Interpolation', 'Custom engine')
  })

  it('puts restore ComfyUI rows under their own header with an endpoint badge and status', () => {
    render(
      <SWRConfig
        value={{
          provider: () => {
            return new Map()
          },
        }}
      >
        <RestoreRows
          kinds={RESTORE_KINDS}
          selectedKind="faces"
          hasCustomSelection={false}
          hasColor={false}
          isDownloading={false}
          onSelect={noop}
          onDownload={noop}
        />
        <RestoreCustomRows
          sources={[CUSTOM_RESTORE]}
          isLoading={false}
          selectedSource={null}
          onSelect={noop}
          extraOptions={[]}
          optionValues={{}}
          onOptionChange={noop}
        />
      </SWRConfig>,
    )

    const headings = screen.getAllByText(/^(Built in|ComfyUI)$/u).map((node) => {
      return node.textContent
    })

    expect(headings).toEqual(['Built in', 'ComfyUI'])
    assertCustomRow('CU1', 'Detail Restore', 'Custom engine')
  })
})
