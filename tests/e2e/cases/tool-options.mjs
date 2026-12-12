import { seedImage } from '../lib/server.mjs'

const WAIT_MS = 30_000

function headers(server) {
  return { cookie: `upai_session=${server.token}`, 'content-type': 'application/json' }
}

async function postTool(server, body) {
  const response = await fetch(`${server.baseUrl}/api/tools`, {
    method: 'POST',
    headers: headers(server),
    body: JSON.stringify(body),
  })

  return { status: response.status, body: await response.json().catch(() => null) }
}

async function waitForTool(server, id) {
  const deadline = Date.now() + WAIT_MS

  while (Date.now() < deadline) {
    const record = await server.api(`/api/tools/${id}`)

    if (record.status === 'completed' || record.status === 'failed') {
      return record
    }

    await new Promise((resolve) => {
      setTimeout(resolve, 400)
    })
  }

  throw new Error('The upscale run never finished')
}

/**
 * A mask belongs to the tool that painted it, so upscale must reject one.
 */
async function optionIsolationCase(context) {
  const { server } = context
  const record = await seedImage(server, `e2e tool options ${String(Date.now())}`)
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The seeded image has no saved output')
  }

  const source = { recordKind: 'image', recordId: record.id, outputId: output.id }
  const base = { role: 'upscale', engine: 'builtin', source, fromVersionId: null }
  const rejected = await postTool(server, {
    ...base,
    inputs: { scale: 2, engine: 'fast', maskId: 'mask-1' },
  })

  if (rejected.status !== 400) {
    throw new Error(`Upscale accepted a mask: ${String(rejected.status)}`)
  }

  const accepted = await postTool(server, { ...base, inputs: { scale: 2 } })

  if (accepted.status !== 201 || accepted.body === null) {
    throw new Error(`Plain upscale was rejected: ${String(accepted.status)}`)
  }

  const run = await waitForTool(server, accepted.body.id)
  const [first] = run.outputs ?? []

  if (first === undefined || first.width !== output.width * 2) {
    throw new Error('Upscale did not write the whole image at the new size')
  }
}

export const widths = [1440, 2560]

export const globs = ['src/core/tools/**', 'src/app/api/tools/**', 'src/features/tools/**']

export const toolOptionCases = [
  {
    name: 'tools/option-isolation',
    run: optionIsolationCase,
  },
]
