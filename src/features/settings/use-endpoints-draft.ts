'use client'

import { useState } from 'react'
import { isNil } from 'lodash-es'
import useSWR from 'swr'

import type { EndpointOverview, EndpointTestResult } from '@/core/api/endpoints'
import { didEndpointInstanceChange, MLX_ENDPOINT_ID } from '@/core/endpoints'
import { fetchEndpoints, saveEndpoints } from '@/lib/api/endpoints'
import { ENDPOINTS_KEY } from '@/lib/api/swr-keys'

import {
  type EndpointRowDraft,
  type EndpointRowPatch,
  type EndpointsDraft,
  isDraftValid,
  nextFreeBadge,
  type TestedEndpoint,
  toInput,
  tokenOf,
  toRow,
} from './endpoint-draft'
import { type EndpointTestOutcome, useEndpointTest } from './use-endpoint-test'

let rowSequence = 0

const TEST_FIELDS = ['baseUrl', 'enabled', 'tokenValue', 'isTokenRemoved'] as const

interface UseEndpointsDraftParams {
  isOpen: boolean
}

interface TestResultParams {
  rows: EndpointRowDraft[]
  key: string
  tested: TestedEndpoint
  result: EndpointTestResult
}

function newRowKey(): string {
  rowSequence += 1

  return `draft-${rowSequence}`
}

function invalidatesTest(patch: EndpointRowPatch): boolean {
  return TEST_FIELDS.some((field) => {
    return field in patch
  })
}

function isExpansionOnly(patch: EndpointRowPatch): boolean {
  return Object.keys(patch).every((field) => {
    return field === 'isExpanded'
  })
}

function clearTest(row: EndpointRowDraft, patch: EndpointRowPatch): EndpointRowDraft {
  const hasSameBaseUrl = isNil(patch.baseUrl) || patch.baseUrl === row.baseUrl
  const instanceId = hasSameBaseUrl ? row.instanceId : null

  return {
    ...row,
    ...patch,
    test: null,
    lastHealth: null,
    instanceId,
    isInstanceReset: hasSameBaseUrl && row.isInstanceReset,
    servesNoModels: false,
    featureWarnings: [],
    skippedModels: [],
    status: 'unknown',
  }
}

/** Engines the app runs itself have their own settings. */
function userRows(data: EndpointOverview): EndpointRowDraft[] {
  return data.endpoints
    .filter((endpoint) => {
      return endpoint.id !== MLX_ENDPOINT_ID
    })
    .map(toRow)
}

function seedRows(data: EndpointOverview | undefined): EndpointRowDraft[] {
  if (isNil(data)) {
    return []
  }

  return userRows(data)
}

function newRow(rows: EndpointRowDraft[], nextBadge: string): EndpointRowDraft {
  return {
    key: newRowKey(),
    id: null,
    label: '',
    badge: nextFreeBadge(rows, nextBadge),
    baseUrl: '',
    enabled: true,
    pricing: { mode: 'model', usd: 0 },
    instanceId: null,
    isInstanceReset: false,
    lastHealth: null,
    videoCount: 0,
    imageCount: 0,
    servesNoModels: false,
    featureWarnings: [],
    skippedModels: [],
    runningJobs: 0,
    status: 'unknown',
    tokenValue: '',
    isTokenRemoved: false,
    hasToken: false,
    tokenHint: null,
    isExpanded: true,
    isRemoved: false,
    isTesting: false,
    test: null,
  }
}

function withTestResult(params: TestResultParams): EndpointRowDraft[] {
  const { rows, key, tested, result } = params

  return rows.map((row) => {
    if (row.key !== key) {
      return row
    }

    if (row.baseUrl !== tested.baseUrl || tokenOf(row) !== tested.token) {
      return row
    }

    if (!result.ok) {
      return { ...row, test: result, status: 'unreachable' }
    }

    const didReset =
      row.isInstanceReset || didEndpointInstanceChange(row.instanceId, result.instanceId)

    const hasModels = result.videoCount + result.imageCount > 0

    return {
      ...row,
      test: result,
      status: 'ok',
      lastHealth: result.lastHealth,
      instanceId: result.instanceId ?? row.instanceId,
      isInstanceReset: !hasModels && didReset,
      videoCount: result.videoCount,
      imageCount: result.imageCount,
      servesNoModels: !hasModels,
      featureWarnings: result.lastHealth?.featureWarnings ?? [],
      skippedModels: result.skippedModels,
    }
  })
}

/** Local endpoint draft. Nothing is written until Save. */
export function useEndpointsDraft(params: UseEndpointsDraftParams): EndpointsDraft {
  const { isOpen } = params
  const swrKey = isOpen ? ENDPOINTS_KEY : null

  const { data } = useSWR<EndpointOverview>(swrKey, fetchEndpoints, {
    revalidateOnFocus: false,
  })

  const [rows, setRows] = useState<EndpointRowDraft[] | null>(null)
  const [isDirty, setIsDirty] = useState(false)

  const currentRows = rows ?? seedRows(data)
  const nextBadge = data?.nextBadge ?? 'CU1'

  const applyResult = (outcome: EndpointTestOutcome) => {
    const { key, tested, result } = outcome

    setRows((current) => {
      return withTestResult({ rows: current ?? seedRows(data), key, tested, result })
    })
  }

  const test = useEndpointTest({ rows: currentRows, onResult: applyResult })

  const onAdd = () => {
    setRows([...currentRows, newRow(currentRows, nextBadge)])
    setIsDirty(true)
  }

  const onChange = (key: string, patch: EndpointRowPatch) => {
    setRows(
      currentRows.map((row) => {
        if (row.key !== key) {
          return row
        }

        const next = { ...row, ...patch }

        if (!invalidatesTest(patch)) {
          return next
        }

        return clearTest(row, patch)
      }),
    )

    if (!isExpansionOnly(patch)) {
      setIsDirty(true)
    }
  }

  const onSave = async (): Promise<void> => {
    const kept = currentRows.filter((row) => {
      return !row.isRemoved
    })

    const next = await saveEndpoints({
      endpoints: kept.map((row) => {
        return toInput(row)
      }),
    })

    setRows(userRows(next))
    setIsDirty(false)
  }

  const reset = () => {
    setRows(null)
    setIsDirty(false)
  }

  return {
    rows: currentRows.map((row) => {
      return { ...row, isTesting: test.testingKey === row.key }
    }),
    nextBadge,
    isLoading: isNil(rows) && isNil(data),
    isDirty,
    isValid: isDraftValid(currentRows),
    onAdd,
    onChange,
    onTest: test.onTest,
    onSave,
    reset,
  }
}
