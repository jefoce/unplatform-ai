import 'server-only'

import { createHash } from 'node:crypto'

import { isUndefined } from 'lodash-es'

import { ENDPOINT_TEST_CACHE_LIMIT } from '@/core/constants'
import type { CustomEndpointLastHealth } from '@/core/schemas/custom-endpoint'

import { globalState } from '../global-state'
import { normalizeBaseUrl } from '../repos/endpoints'

export interface LastTestParams {
  baseUrl: string
  token: string | null
}

interface EndpointTestEntry {
  lastHealth: CustomEndpointLastHealth | null
  checkedAt: string
}

const testCache = globalState<Map<string, EndpointTestEntry>>('endpointTestHealth', () => {
  return new Map()
})

const testRuns = globalState<Map<string, number>>('endpointTestRuns', () => {
  return new Map()
})

interface SetTestCacheEntryParams {
  key: string
  entry: EndpointTestEntry
}

/**
 * Adds one entry, evicting the oldest insertion when the cache is full.
 */
export function setTestCacheEntry(params: SetTestCacheEntryParams): void {
  const { key, entry } = params

  if (!testCache.has(key) && testCache.size >= ENDPOINT_TEST_CACHE_LIMIT) {
    const oldest = testCache.keys().next().value

    if (!isUndefined(oldest)) {
      testCache.delete(oldest)
    }
  }

  testCache.set(key, entry)
}

export function testKey(params: LastTestParams): string {
  const hash = createHash('sha256')
    .update(params.token ?? '')
    .digest('hex')

  return `${normalizeBaseUrl(params.baseUrl)}\n${hash}`
}

/**
 * Marks a new run for the key and returns its number.
 */
export function startTestRun(key: string): number {
  const run = (testRuns.get(key) ?? 0) + 1

  testRuns.set(key, run)

  return run
}

/**
 * False when a newer run for the same key already started.
 */
export function isNewestTestRun(key: string, run: number): boolean {
  return testRuns.get(key) === run
}

/**
 * Latest successful test for one normalized URL and token. Server-owned.
 */
export function lastTestFor(params: LastTestParams): CustomEndpointLastHealth | null {
  return testCache.get(testKey(params))?.lastHealth ?? null
}

/**
 * When the latest test ran, success or failure. Null when no test ran.
 */
export function lastTestAt(params: LastTestParams): string | null {
  return testCache.get(testKey(params))?.checkedAt ?? null
}

export function forgetLastTest(params: LastTestParams): void {
  testCache.delete(testKey(params))
}

/**
 * Drops every cached test. Called after a save and when the draft is discarded.
 */
export function clearEndpointTests(): void {
  testCache.clear()
  testRuns.clear()
}

export function __resetEndpointTestsForTests(): void {
  clearEndpointTests()
}
