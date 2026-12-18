import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import sharp from 'sharp'

import type { EditStack, EditVersion } from '../../src/core/schemas/edit-stack'
import type { ImageRecord } from '../../src/core/schemas/image-record'
import type { ToolRecord } from '../../src/core/schemas/tool-record'
import * as editFiles from '../../src/server/edits/edit-files'
import * as stacks from '../../src/server/repos/edit-stacks'
import * as images from '../../src/server/repos/images'

export interface Card {
  recordId: string
  outputId: string
}

interface CardParams {
  root: string
  width: number
  height: number
}

interface VersionParams {
  recordId: string
  parentId: string | null
  toolId: string
  label: string
  width: number
  height: number
}

export interface ThreeVersionStack {
  card: Card
  original: EditVersion
  upscaled: EditVersion
  removed: EditVersion
}

export interface RunVersionStack {
  card: Card
  original: EditVersion
  upscaleRun: EditVersion
  runId: string
}

function imageRecord(params: CardParams & Card): ImageRecord {
  const { recordId, outputId, width, height } = params
  const now = new Date().toISOString()

  return {
    id: recordId,
    createdAt: now,
    updatedAt: now,
    status: 'completed',
    provider: 'openrouter',
    preset: { id: 'mock', title: 'Mock', slug: 'mock' },
    input: {
      presetId: 'mock',
      prompt: 'a red square',
      count: 1,
      aspectRatio: '1:1',
      resolution: null,
      quality: null,
      background: null,
      references: [],
      seed: null,
    },
    outputs: [
      {
        id: outputId,
        index: 0,
        status: 'saved',
        file: `${recordId}-0.png`,
        mediaType: 'image/png',
        width,
        height,
        bytes: 0,
        favorite: false,
        seed: null,
      },
    ],
    seedUsed: null,
    cost: {
      pricingVersion: 0,
      currency: 'USD',
      unit: 'image',
      estimatedUsd: 0,
      actualUsd: 0,
      priceSource: 'mock',
      billed: true,
    },
  }
}

async function solidPng(file: string, width: number, height: number, rgb: number[]): Promise<void> {
  const [r, g, b] = rgb

  await fs.mkdir(path.dirname(file), { recursive: true })

  await sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: r ?? 0, g: g ?? 0, b: b ?? 0, alpha: 1 },
    },
  })
    .png()
    .toFile(file)
}

export async function createCard(params: CardParams): Promise<Card> {
  const { root, width, height } = params
  const recordId = randomUUID()
  const outputId = randomUUID()
  const file = path.join(root, 'images', `${recordId}-0.png`)

  await solidPng(file, width, height, [220, 40, 60])
  await images.saveImage(imageRecord({ root, recordId, outputId, width, height }))

  return { recordId, outputId }
}

async function storeVersion(params: VersionParams): Promise<EditVersion> {
  const { recordId, parentId, toolId, label, width, height } = params
  const versionId = randomUUID()
  const name = editFiles.editVersionFileName({ versionId, ext: 'png' })
  const file = path.join(editFiles.editRecordDir(recordId), name)

  await solidPng(file, width, height, [10, 120, 200])

  return {
    id: versionId,
    parentId,
    toolId,
    file: editFiles.editVersionRef({ recordId, name }),
    width,
    height,
    hasAlpha: false,
    label,
    createdAt: new Date().toISOString(),
    status: 'completed',
  }
}

export async function createThreeVersionStack(root: string): Promise<ThreeVersionStack> {
  const card = await createCard({ root, width: 60, height: 40 })

  const original = await storeVersion({
    recordId: card.recordId,
    parentId: null,
    toolId: 'original',
    label: 'Original',
    width: 60,
    height: 40,
  })

  const upscaled = await storeVersion({
    recordId: card.recordId,
    parentId: original.id,
    toolId: 'upscale',
    label: 'Upscale 4x',
    width: 240,
    height: 160,
  })

  const removed = await storeVersion({
    recordId: card.recordId,
    parentId: upscaled.id,
    toolId: 'remove_background',
    label: 'Remove background',
    width: 240,
    height: 160,
  })

  const stack: EditStack = {
    recordId: card.recordId,
    coverId: removed.id,
    versions: [original, upscaled, removed],
  }

  await stacks.saveEditStack(stack)

  return { card, original, upscaled, removed }
}

/**
 * Stack whose upscale version keeps its run id as the tool id, as a real run does.
 */
export async function createRunVersionStack(root: string): Promise<RunVersionStack> {
  const card = await createCard({ root, width: 60, height: 40 })
  const runId = randomUUID()

  const original = await storeVersion({
    recordId: card.recordId,
    parentId: null,
    toolId: 'original',
    label: 'Original',
    width: 60,
    height: 40,
  })

  const upscaleRun = await storeVersion({
    recordId: card.recordId,
    parentId: original.id,
    toolId: runId,
    label: 'Upscale 2x',
    width: 120,
    height: 80,
  })

  await stacks.saveEditStack({
    recordId: card.recordId,
    coverId: upscaleRun.id,
    versions: [original, upscaleRun],
  })

  return { card, original, upscaleRun, runId }
}

interface ToolRecordParams {
  card: Card
  role: ToolRecord['role']
  fromVersionId: string | null
  inputs: ToolRecord['inputs']
}

export function toolRecord(params: ToolRecordParams): ToolRecord {
  const { card, role, fromVersionId, inputs } = params
  const now = new Date().toISOString()

  return {
    id: randomUUID(),
    createdAt: now,
    updatedAt: now,
    role,
    engine: 'builtin',
    source: { recordKind: 'image', recordId: card.recordId, outputId: card.outputId },
    fromVersionId,
    inputs,
    status: 'running',
    cost: { currency: 'USD', estimatedUsd: 0, actualUsd: null, priceSource: 'mock' },
    outputs: [],
  }
}
