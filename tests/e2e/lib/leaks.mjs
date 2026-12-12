export const LEAK_LIMITS = {
  heapBytes: 16 * 1024 * 1024,
  domNodes: 300,
  windowListeners: 16,
  documentListeners: 16,
  resourceCount: 8,
  fdCount: 8,
}

/**
 * Difference between two leak snapshots. A negative value means the second is smaller.
 */
export function leakDelta(before, after) {
  return {
    heapBytes: after.heapBytes - before.heapBytes,
    domNodes: after.domNodes - before.domNodes,
    windowListeners: after.windowListeners - before.windowListeners,
    documentListeners: after.documentListeners - before.documentListeners,
    resourceCount: after.resourceCount - before.resourceCount,
    fdCount:
      after.fdCount === null || before.fdCount === null ? null : after.fdCount - before.fdCount,
  }
}

/**
 * Human sentences for every counter that grew past its limit.
 */
export function leakFailures(before, after) {
  const delta = leakDelta(before, after)
  const failures = []

  for (const name of [
    'heapBytes',
    'domNodes',
    'windowListeners',
    'documentListeners',
    'resourceCount',
  ]) {
    if (delta[name] > LEAK_LIMITS[name]) {
      failures.push(`${name} grew by ${String(delta[name])} over ${String(LEAK_LIMITS[name])}`)
    }
  }

  if (delta.fdCount !== null && delta.fdCount > LEAK_LIMITS.fdCount) {
    failures.push(`fdCount grew by ${String(delta.fdCount)} over ${String(LEAK_LIMITS.fdCount)}`)
  }

  return failures
}

async function listenerCount(driver, expression) {
  const evaluated = await driver.send('Runtime.evaluate', { expression, objectGroup: 'leaks' })
  const objectId = evaluated.result?.objectId

  if (objectId === undefined) {
    return 0
  }

  try {
    const found = await driver.send('DOMDebugger.getEventListeners', { objectId })

    return found.listeners.length
  } finally {
    await driver.send('Runtime.releaseObject', { objectId })
  }
}

/**
 * Heap, DOM, listener and file descriptor counters for one page and its server.
 */
export async function readLeakSnapshot(params) {
  const { driver, server } = params

  await driver.send('HeapProfiler.enable')
  await driver.send('Runtime.enable')
  await driver.send('HeapProfiler.collectGarbage')

  const heap = await driver.send('Runtime.getHeapUsage')
  const dom = await driver.send('Memory.getDOMCounters')
  const windowListeners = await listenerCount(driver, 'window')
  const documentListeners = await listenerCount(driver, 'document')
  const counters = await server.api('/api/dev/leaks')
  const resourceCount = Object.values(counters.resources).reduce((sum, count) => {
    return sum + count
  }, 0)

  return {
    heapBytes: heap.usedSize,
    domNodes: dom.nodes,
    windowListeners,
    documentListeners,
    resourceCount,
    fdCount: counters.fdCount,
  }
}
