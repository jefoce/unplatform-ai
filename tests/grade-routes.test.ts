import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { beforeAll, describe, expect, it, vi } from 'vitest'

import { NEUTRAL_GRADE } from '@/core/grade/grade'

const ROOT = path.join(os.tmpdir(), `cf-grade-routes-${process.pid}-${Date.now()}`)

process.env.STORAGE_ROOT = ROOT

vi.mock('@/server/session', () => {
  return {
    hasSession: () => {
      return true
    },
  }
})

const grades = await import('@/app/api/grades/[version-id]/route')
const looks = await import('@/app/api/grade-looks/route')
const look = await import('@/app/api/grade-looks/[look-id]/route')
const { saveVersionGrade } = await import('@/server/repos/grades')

const { gradeFilePath, removeEditStackFiles, removeEditVersionFiles } =
  await import('@/server/fs/edit-files')

const GRADE = { ...NEUTRAL_GRADE, contrast: 20 }

interface NamedLook {
  id: string
  name: string
}

beforeAll(async () => {
  for (const name of ['edits', 'grades', 'grade-looks']) {
    await fs.mkdir(path.join(ROOT, name), { recursive: true })
  }
})

function request(route: string, body?: unknown): Request {
  const url = `http://127.0.0.1:3000${route}`
  const headers = { host: '127.0.0.1:3000', origin: 'http://127.0.0.1:3000' }

  if (body === undefined) {
    return new Request(url, { headers })
  }

  return new Request(url, {
    method: 'POST',
    headers: { ...headers, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

function readGrade(versionId: string): Promise<Response> {
  return grades.GET(request('/api/grades/version'), {
    params: Promise.resolve({ 'version-id': versionId }),
  })
}

async function gradeStatus(versionId: string): Promise<number> {
  const response = await readGrade(versionId)

  return response.status
}

async function lookNames(): Promise<string[]> {
  const response = await looks.GET(request('/api/grade-looks'))
  const list = (await response.json()) as NamedLook[]

  return list.map((item) => {
    return item.name
  })
}

describe('grade of a version', () => {
  it('is served as saved, and 404 for a version without one', async () => {
    const id = randomUUID()

    await saveVersionGrade(id, GRADE)

    const response = await readGrade(id)

    expect(await response.json()).toEqual(GRADE)
    expect(await gradeStatus(randomUUID())).toBe(404)
    expect(await gradeStatus('../settings')).toBe(400)
  })

  it('goes away with its version', async () => {
    const recordId = randomUUID()
    const id = randomUUID()

    await saveVersionGrade(id, GRADE)

    await removeEditVersionFiles(recordId, {
      id,
      parentId: null,
      toolId: randomUUID(),
      file: `edits/${recordId}/${id}.png`,
      width: 1,
      height: 1,
      hasAlpha: false,
      label: 'Grade',
      createdAt: new Date().toISOString(),
      status: 'completed',
    })

    expect(await gradeStatus(id)).toBe(404)
  })

  it('goes away with its item, and leaves other grades alone', async () => {
    const recordId = randomUUID()
    const mine = randomUUID()
    const other = randomUUID()
    const dir = path.join(ROOT, 'edits', recordId)

    await fs.mkdir(dir, { recursive: true })
    await fs.writeFile(path.join(dir, `${mine}.png`), 'x')
    await saveVersionGrade(mine, GRADE)
    await saveVersionGrade(other, GRADE)
    await removeEditStackFiles(recordId)

    await expect(fs.stat(gradeFilePath(mine))).rejects.toThrow('ENOENT')
    expect(await gradeStatus(other)).toBe(200)
  })
})

describe('saved looks', () => {
  it('are saved, replaced by name and deleted', async () => {
    const created = await looks.POST(request('/api/grade-looks', { name: 'Harbor', grade: GRADE }))
    const saved = (await created.json()) as NamedLook

    expect(created.status).toBe(201)

    await looks.POST(request('/api/grade-looks', { name: 'harbor', grade: NEUTRAL_GRADE }))

    expect(await lookNames()).toEqual(['harbor'])

    const removed = await look.DELETE(request(`/api/grade-looks/${saved.id}`), {
      params: Promise.resolve({ 'look-id': saved.id }),
    })

    expect(removed.status).toBe(204)
    expect(await lookNames()).toEqual([])
  })

  it('refuse a value outside its slider', async () => {
    const grade = { ...GRADE, contrast: 900 }
    const response = await looks.POST(request('/api/grade-looks', { name: 'Too much', grade }))

    expect(response.status).toBe(400)
  })
})
