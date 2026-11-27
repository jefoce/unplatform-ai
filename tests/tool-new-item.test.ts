import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { isNil } from 'lodash-es'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import type * as RunLocalModule from '@/server/jobs/tool-run-local'
import type * as EditStacksModule from '@/server/repos/edit-stacks'
import type * as GenerationsModule from '@/server/repos/generations'
import type * as ImagesModule from '@/server/repos/images'
import type * as ToolsModule from '@/server/repos/tools'

import type * as FixturesModule from './helpers/edit-version-fixtures'

const ROOT = path.join(os.tmpdir(), `tool-new-item-${process.pid}-${Date.now()}`)
const PREVIOUS_ROOT = process.env.STORAGE_ROOT
const PREVIOUS_UPSCALE_MOCK = process.env.UPSCALE_MOCK

process.env.STORAGE_ROOT = ROOT
process.env.UPSCALE_MOCK = '1'

let fixtures: typeof FixturesModule
let tools: typeof ToolsModule
let stacks: typeof EditStacksModule
let images: typeof ImagesModule
let generations: typeof GenerationsModule
let runLocalTool: typeof RunLocalModule.runLocalTool

beforeAll(async () => {
  await fs.mkdir(ROOT, { recursive: true })

  fixtures = await import('./helpers/edit-version-fixtures')
  tools = await import('@/server/repos/tools')
  stacks = await import('@/server/repos/edit-stacks')
  images = await import('@/server/repos/images')
  generations = await import('@/server/repos/generations')
  runLocalTool = (await import('@/server/jobs/tool-run-local')).runLocalTool
})

afterAll(async () => {
  process.env.STORAGE_ROOT = PREVIOUS_ROOT
  process.env.UPSCALE_MOCK = PREVIOUS_UPSCALE_MOCK

  await fs.rm(ROOT, { recursive: true, force: true })
})

describe('a new-item tool run', () => {
  it('creates an image record with the source and the result as versions', async () => {
    const { card, upscaled } = await fixtures.createThreeVersionStack(ROOT)

    const base = fixtures.toolRecord({
      card,
      role: 'upscale',
      fromVersionId: upscaled.id,
      inputs: { scale: 2 },
    })

    const record = {
      ...base,
      destination: 'new-item' as const,
      origin: { kind: 'tool' as const, tool: 'upscale' as const, options: {} },
    }

    await tools.saveTool(record)
    await runLocalTool(record.id, new AbortController().signal)

    const saved = await tools.getTool(record.id)

    if (isNil(saved) || isNil(saved.savedAs)) {
      throw new Error('Expected a saved new item')
    }

    expect(saved.status).toBe('completed')

    const savedAs = saved.savedAs
    const image = await images.getImage(savedAs)

    if (isNil(image)) {
      throw new Error('Expected the new image')
    }

    expect(image.origin?.kind).toBe('tool')
    expect(image.cost.actualUsd).toBe(0)
    expect(image.derivedFrom).toBe(card.recordId)

    const stack = await stacks.readEditStack(savedAs)

    if (isNil(stack)) {
      throw new Error('Expected the new stack')
    }

    const [v1, v2] = stack.versions

    expect(stack.versions).toHaveLength(2)
    expect(v2?.parentId).toBe(v1?.id)
    expect(stack.coverId).toBe(v2?.id)

    const sourceStack = await stacks.readEditStack(card.recordId)

    const toolVersions = sourceStack?.versions.filter((version) => {
      return version.toolId === record.id
    })

    expect(toolVersions).toEqual([])
  })

  it('keeps the version destination on the source record', async () => {
    const { card, upscaled } = await fixtures.createThreeVersionStack(ROOT)

    const record = fixtures.toolRecord({
      card,
      role: 'upscale',
      fromVersionId: upscaled.id,
      inputs: { scale: 2 },
    })

    await tools.saveTool(record)
    await runLocalTool(record.id, new AbortController().signal)

    const saved = await tools.getTool(record.id)

    expect(saved?.status).toBe('completed')
    expect(saved?.savedAs).toBeUndefined()

    const stack = await stacks.readEditStack(card.recordId)

    const toolVersions = stack?.versions.filter((version) => {
      return version.toolId === record.id
    })

    expect(toolVersions).toHaveLength(1)

    const generated = await generations.listGenerations()

    expect(generated).toEqual([])
  })
})
