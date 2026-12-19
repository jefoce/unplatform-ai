// @vitest-environment node
import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import type * as EditCoverRoute from '@/app/api/edits/[record-id]/cover/route'
import type * as EditStackRoute from '@/app/api/edits/[record-id]/route'
import type * as EditVersionRoute from '@/app/api/edits/[record-id]/versions/[version-id]/route'
import type { EditStack, EditVersion } from '@/core/schemas/edit-stack'
import type * as EditFiles from '@/server/fs/edit-files'
import type * as EditStacksRepo from '@/server/repos/edit-stacks'
import type * as GenerationsRepo from '@/server/repos/generations'

import { storedRecord } from './helpers/stored-record'

const ROOT = path.join(os.tmpdir(), `edit-routes-${process.pid}-${Date.now()}`)
const PREVIOUS_ROOT = process.env.STORAGE_ROOT

process.env.STORAGE_ROOT = ROOT

vi.mock('@/server/session', () => {
  return {
    hasSession: () => {
      return true
    },
  }
})

let repo: typeof EditStacksRepo
let generations: typeof GenerationsRepo
let files: typeof EditFiles
let stackRoute: typeof EditStackRoute
let coverRoute: typeof EditCoverRoute
let versionRoute: typeof EditVersionRoute

beforeAll(async () => {
  await fs.mkdir(ROOT, { recursive: true })

  repo = await import('@/server/repos/edit-stacks')
  generations = await import('@/server/repos/generations')
  files = await import('@/server/fs/edit-files')
  stackRoute = await import('@/app/api/edits/[record-id]/route')
  coverRoute = await import('@/app/api/edits/[record-id]/cover/route')
  versionRoute = await import('@/app/api/edits/[record-id]/versions/[version-id]/route')
})

afterAll(async () => {
  process.env.STORAGE_ROOT = PREVIOUS_ROOT
  await fs.rm(ROOT, { recursive: true, force: true })
})

function request(method: string, url: string, body?: unknown): Request {
  return new Request(url, {
    method,
    headers: {
      host: '127.0.0.1:3000',
      'sec-fetch-site': 'same-origin',
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

function stackContext(recordId: string) {
  return { params: Promise.resolve({ 'record-id': recordId }) }
}

function versionContext(recordId: string, versionId: string) {
  return { params: Promise.resolve({ 'record-id': recordId, 'version-id': versionId }) }
}

interface VersionParams {
  id: string
  parentId: string | null
  recordId: string
}

function editVersion(params: VersionParams): EditVersion {
  const { id, parentId, recordId } = params

  return {
    id,
    parentId,
    toolId: 'upscale',
    file: files.editVersionRef({ recordId, name: `${id}.png` }),
    width: 64,
    height: 64,
    hasAlpha: false,
    label: 'Upscale 4x',
    createdAt: '2026-01-01T00:00:00.000Z',
    status: 'completed',
  }
}

interface StackParams {
  recordId: string
  rootId: string
  childId: string
  grandChildId: string
}

function threeLevelStack(params: StackParams): EditStack {
  const { recordId, rootId, childId, grandChildId } = params

  return {
    recordId,
    coverId: rootId,
    versions: [
      editVersion({ id: rootId, parentId: null, recordId }),
      editVersion({ id: childId, parentId: rootId, recordId }),
      editVersion({ id: grandChildId, parentId: childId, recordId }),
    ],
  }
}

describe('edit stack routes', () => {
  it('returns the stack and sets a version as cover', async () => {
    const recordId = randomUUID()
    const rootId = randomUUID()
    const childId = randomUUID()
    const grandChildId = randomUUID()

    await repo.saveEditStack(threeLevelStack({ recordId, rootId, childId, grandChildId }))
    await generations.saveGeneration(storedRecord(recordId))

    const found = await stackRoute.GET(
      request('GET', `http://127.0.0.1:3000/api/edits/${recordId}`),
      stackContext(recordId),
    )

    expect(found.status).toBe(200)

    const patched = await coverRoute.PATCH(
      request('PATCH', `http://127.0.0.1:3000/api/edits/${recordId}/cover`, {
        coverId: childId,
      }),
      stackContext(recordId),
    )

    expect(patched.status).toBe(200)
    expect((await repo.readEditStack(recordId))?.coverId).toBe(childId)
    expect((await generations.loadGeneration(recordId))?.edits?.coverId).toBe(childId)
  })

  it('rejects a cover id that is not in the stack', async () => {
    const recordId = randomUUID()
    const rootId = randomUUID()
    const childId = randomUUID()
    const grandChildId = randomUUID()

    await repo.saveEditStack(threeLevelStack({ recordId, rootId, childId, grandChildId }))

    const response = await coverRoute.PATCH(
      request('PATCH', `http://127.0.0.1:3000/api/edits/${recordId}/cover`, {
        coverId: randomUUID(),
      }),
      stackContext(recordId),
    )

    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: 'Version not found' })
  })

  it('refuses a version with children until confirm is sent', async () => {
    const recordId = randomUUID()
    const rootId = randomUUID()
    const childId = randomUUID()
    const grandChildId = randomUUID()

    await repo.saveEditStack(threeLevelStack({ recordId, rootId, childId, grandChildId }))

    const refused = await versionRoute.DELETE(
      request('DELETE', `http://127.0.0.1:3000/api/edits/${recordId}/versions/${childId}`),
      versionContext(recordId, childId),
    )

    expect(refused.status).toBe(409)

    const removed = await versionRoute.DELETE(
      request(
        'DELETE',
        `http://127.0.0.1:3000/api/edits/${recordId}/versions/${childId}?confirm=1`,
      ),
      versionContext(recordId, childId),
    )

    const stack = await repo.readEditStack(recordId)

    expect(removed.status).toBe(204)

    expect(
      stack?.versions.map((version) => {
        return version.id
      }),
    ).toEqual([rootId, grandChildId])

    expect(
      stack?.versions.find((version) => {
        return version.id === grandChildId
      })?.parentId,
    ).toBe(rootId)
  })
})

describe('edit cover and version errors', () => {
  it('returns 404 when patching a missing stack', async () => {
    const recordId = randomUUID()

    const response = await coverRoute.PATCH(
      request('PATCH', `http://127.0.0.1:3000/api/edits/${recordId}/cover`, {
        coverId: randomUUID(),
      }),
      stackContext(recordId),
    )

    expect(response.status).toBe(404)
    expect(await response.json()).toEqual({ error: 'Edit stack not found' })
  })

  it('rejects an incomplete version as cover', async () => {
    const recordId = randomUUID()
    const rootId = randomUUID()
    const pendingId = randomUUID()
    const root = editVersion({ id: rootId, parentId: null, recordId })

    const pending = {
      ...editVersion({ id: pendingId, parentId: rootId, recordId }),
      status: 'running' as const,
    }

    await repo.saveEditStack({ recordId, coverId: rootId, versions: [root, pending] })

    const response = await coverRoute.PATCH(
      request('PATCH', `http://127.0.0.1:3000/api/edits/${recordId}/cover`, {
        coverId: pendingId,
      }),
      stackContext(recordId),
    )

    expect(response.status).toBe(400)

    expect(await response.json()).toEqual({
      error: 'Only a completed version can be the cover',
    })
  })

  it('returns 404 when deleting a missing version', async () => {
    const recordId = randomUUID()
    const rootId = randomUUID()
    const childId = randomUUID()
    const grandChildId = randomUUID()

    await repo.saveEditStack(threeLevelStack({ recordId, rootId, childId, grandChildId }))

    const response = await versionRoute.DELETE(
      request('DELETE', `http://127.0.0.1:3000/api/edits/${recordId}/versions/${randomUUID()}`),
      versionContext(recordId, randomUUID()),
    )

    expect(response.status).toBe(404)
    expect(await response.json()).toEqual({ error: 'Version not found' })
  })
})

describe('edit version deletes', () => {
  it('refuses to delete the original version', async () => {
    const recordId = randomUUID()
    const rootId = randomUUID()
    const childId = randomUUID()
    const grandChildId = randomUUID()

    await repo.saveEditStack(threeLevelStack({ recordId, rootId, childId, grandChildId }))

    const response = await versionRoute.DELETE(
      request('DELETE', `http://127.0.0.1:3000/api/edits/${recordId}/versions/${rootId}`),
      versionContext(recordId, rootId),
    )

    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: 'The original version cannot be deleted' })
  })

  it('deletes the whole stack and its files', async () => {
    const recordId = randomUUID()
    const rootId = randomUUID()
    const childId = randomUUID()
    const grandChildId = randomUUID()
    const stack = threeLevelStack({ recordId, rootId, childId, grandChildId })
    const rootFile = path.join(ROOT, stack.versions[0]?.file ?? '')

    await fs.mkdir(path.dirname(rootFile), { recursive: true })
    await fs.writeFile(rootFile, 'png')
    await repo.saveEditStack(stack)

    const response = await stackRoute.DELETE(
      request('DELETE', `http://127.0.0.1:3000/api/edits/${recordId}`),
      stackContext(recordId),
    )

    expect(response.status).toBe(204)
    expect(await repo.readEditStack(recordId)).toBeNull()
    await expect(fs.stat(files.editRecordDir(recordId))).rejects.toThrow()
  })
})
