import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

import type { RecordKind } from '@/core/feed/grid-item'
import { DEMO_FIXTURES, type DemoFixture, DemoFixturesSchema } from '@/core/schemas/demo-fixtures'

const FIXTURES_DIR = path.join(process.cwd(), 'src/server/demo/fixtures')

const CONTENT_TYPES = {
  video: 'video/mp4',
  image: 'image/png',
} as const satisfies Record<RecordKind, string>

/**
 * Parsed at import, so a broken fixture list fails before a generation.
 */
const fixtures = DemoFixturesSchema.parse(DEMO_FIXTURES)

/**
 * Fixture for one media kind.
 * Throws when the list misses it.
 */
function demoFixture(kind: RecordKind): DemoFixture {
  const fixture = fixtures.find((item) => {
    return item.kind === kind
  })

  if (!fixture) {
    throw new Error(`[unplatform-ai] demo fixture missing for ${kind}`)
  }

  return fixture
}

/**
 * Reads the fixture media file from disk.
 */
export async function readDemoFixture(kind: RecordKind): Promise<Buffer> {
  return fs.readFile(path.join(FIXTURES_DIR, demoFixture(kind).result))
}

/**
 * Fixture media as a provider response.
 */
export async function demoFixtureResponse(kind: RecordKind): Promise<Response> {
  const bytes = await readDemoFixture(kind)

  return new Response(Uint8Array.from(bytes), {
    headers: { 'content-type': CONTENT_TYPES[kind] },
  })
}
