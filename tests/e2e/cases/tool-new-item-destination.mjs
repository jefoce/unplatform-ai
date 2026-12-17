import { seedImage } from '../lib/server.mjs'

const WAIT_MS = 60_000
const POLL_MS = 250

function assert(condition, message) {
  if (!condition) {
    throw new Error(message)
  }
}

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

async function waitTool(server, id) {
  const deadline = Date.now() + WAIT_MS

  while (Date.now() < deadline) {
    const record = await server.api(`/api/tools/${id}`)

    if (record.status === 'completed') {
      return record
    }

    if (record.status === 'failed' || record.status === 'cancelled') {
      throw new Error(`The tool run is ${record.status}: ${String(record.error ?? 'no error')}`)
    }

    await sleep(POLL_MS)
  }

  throw new Error(`The tool run ${id} timed out`)
}

async function createRun(server, body) {
  return server.api('/api/tools', {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

async function newItemCase(context) {
  const { server } = context
  const record = await seedImage(server, `e2e new item ${String(Date.now())}`)
  const source = { recordKind: 'image', recordId: record.id }

  const warm = await createRun(server, {
    role: 'remove_background',
    engine: 'builtin',
    source,
    fromVersionId: null,
    inputs: { edge: 'soft' },
    origin: { kind: 'tool', tool: 'remove_background', options: {} },
    destination: 'version',
  })

  await waitTool(server, warm.id)

  const before = await server.api(`/api/edits/${record.id}`)
  const parent = before.versions[before.versions.length - 1]
  const run = await createRun(server, {
    role: 'upscale',
    engine: 'builtin',
    source,
    fromVersionId: parent.id,
    inputs: { scale: 2 },
    origin: { kind: 'tool', tool: 'upscale', options: {} },
    destination: 'new-item',
  })

  const finished = await waitTool(server, run.id)
  const savedAs = finished.savedAs

  assert(typeof savedAs === 'string', `the run saved no new item: ${String(savedAs)}`)

  const stack = await server.api(`/api/edits/${savedAs}`)

  assert(stack.versions.length === 2, `the new stack has ${String(stack.versions.length)} versions`)
  assert(
    stack.versions[1].parentId === stack.versions[0].id,
    `the new version descends from ${String(stack.versions[1].parentId)}`,
  )

  const after = await server.api(`/api/edits/${record.id}`)
  const left = after.versions.filter((version) => {
    return version.toolId === run.id
  })

  assert(left.length === 0, `the source stack kept ${String(left.length)} result versions`)

  const image = await server.api(`/api/images/${savedAs}`)

  assert(image.derivedFrom === record.id, `the new item descends from ${String(image.derivedFrom)}`)
}

export const toolNewItemCases = [
  {
    name: 'tool/new-item-destination',
    run: newItemCase,
    serverEnv: { OPENROUTER_MOCK: '1' },
  },
]
