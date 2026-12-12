// @vitest-environment jsdom
import fs from 'node:fs'
import path from 'node:path'

import { createElement, type ReactNode } from 'react'
import { renderHook, waitFor } from '@testing-library/react'
import useSWR, { SWRConfig } from 'swr'
import { describe, expect, it } from 'vitest'

import {
  CREDITS_KEY,
  MODELS_KEY,
  SECRETS_KEY,
  SYSTEM_CAPABILITIES_KEY,
  TOOLS_AVAILABLE_PREFIX,
} from '@/lib/api/swr-keys'
import { SWR_DEFAULTS } from '@/lib/swr-config'

const SRC = path.join(process.cwd(), 'src')

function listSource(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const target = path.join(dir, entry.name)

    if (entry.isDirectory()) {
      return listSource(target)
    }

    return /\.(ts|tsx)$/.test(entry.name) ? [target] : []
  })
}

describe('boot fetch keys', () => {
  it('keys every boot endpoint by one absolute API URL', () => {
    const keys = [
      MODELS_KEY,
      SECRETS_KEY,
      CREDITS_KEY,
      TOOLS_AVAILABLE_PREFIX,
      SYSTEM_CAPABILITIES_KEY,
    ]

    expect(
      keys.every((key) => {
        return key.startsWith('/api/')
      }),
    ).toBe(true)

    expect(new Set(keys).size).toBe(keys.length)
  })

  it('keeps the system capabilities key in one module', () => {
    const offenders = listSource(SRC).filter((file) => {
      return (
        path.basename(file) !== 'swr-keys.ts' &&
        /['"]system-capabilities['"]/.test(fs.readFileSync(file, 'utf8'))
      )
    })

    expect(offenders).toEqual([])
  })
})

interface WrapperProps {
  children: ReactNode
}

describe('SWR dedupe', () => {
  it('fetches a boot URL once across two mounts in the window', async () => {
    const cache = new Map()
    let fetches = 0

    const fetcher = async () => {
      fetches += 1

      return 'ready'
    }

    const wrapper = (props: WrapperProps) => {
      return createElement(
        SWRConfig,
        {
          value: {
            ...SWR_DEFAULTS,
            provider: () => {
              return cache
            },
          },
        },
        props.children,
      )
    }

    const first = renderHook(
      () => {
        return useSWR(MODELS_KEY, fetcher)
      },
      { wrapper },
    )

    await waitFor(() => {
      expect(first.result.current.data).toBe('ready')
    })

    first.unmount()

    const second = renderHook(
      () => {
        return useSWR(MODELS_KEY, fetcher)
      },
      { wrapper },
    )

    await waitFor(() => {
      expect(second.result.current.data).toBe('ready')
    })

    expect(fetches).toBe(1)
  })
})
