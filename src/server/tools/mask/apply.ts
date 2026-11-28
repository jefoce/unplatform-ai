import 'server-only'

import fs from 'node:fs/promises'

import { isNil } from 'lodash-es'

import { combineMasks } from '@/core/tools/mask/masks'
import { TOOL_CATALOG } from '@/core/tools/tool-catalog'
import { type MaskApplyToolInput, MaskApplyToolInputSchema } from '@/core/tools/tool-inputs'
import type { ToolOutput } from '@/core/tools/tool-output'

import { HttpError } from '../../errors'
import { resolveMediaRef } from '../../fs/media-ref'
import { writeRunTempFile } from '../../jobs/tool-run-outputs'
import { loadTool } from '../../repos/tools'
import { recordSourceId } from '../common'
import { resolveToolSource } from '../source'
import { applyMaskOps, composeRgba, encodeMaskPng, encodePng, readRgb, resizeMask } from './image'

interface MaskSize {
  width: number
  height: number
}

interface LoadMaskParams {
  maskId: string
  size: MaskSize
  inputs: MaskApplyToolInput
}

async function loadMask(params: LoadMaskParams): Promise<Uint8Array> {
  const { maskId, size, inputs } = params
  const resolved = await resolveMediaRef(maskId.split('/'))
  const file = await fs.readFile(resolved.absolutePath)
  const resized = await resizeMask({ mask: file, width: size.width, height: size.height })

  return applyMaskOps({
    mask: resized,
    width: size.width,
    height: size.height,
    isInvert: inputs.invert,
    grow: inputs.grow,
    feather: inputs.feather,
  })
}

/**
 * Applies stored mask PNGs to the source image.
 * Mask ids are media refs, and several masks combine by their highest alpha.
 */
export async function runMaskApplyTool(params: RunMaskApplyParams): Promise<ToolOutput[]> {
  const { id, signal } = params
  const record = await loadTool(id)

  if (isNil(record)) {
    throw new HttpError(404, 'Tool not found')
  }

  if (record.role !== 'mask_apply') {
    throw new HttpError(400, 'Tool is not a mask apply job')
  }

  const recordId = recordSourceId(record)
  const inputs = MaskApplyToolInputSchema.safeParse(record.inputs)

  if (!inputs.success) {
    throw new HttpError(400, 'Invalid mask apply input')
  }

  const source = await resolveToolSource({
    record,
    fromVersionId: record.fromVersionId ?? null,
    kind: 'image',
    action: TOOL_CATALOG.mask.verb,
  })

  const size = { width: source.width, height: source.height }

  const masks = await Promise.all(
    inputs.data.maskIds.map((maskId) => {
      return loadMask({ maskId, size, inputs: inputs.data })
    }),
  )

  const mask = combineMasks(masks, source.width * source.height)

  signal?.throwIfAborted()

  const original = await readRgb(source.file)

  if (original.width !== size.width || original.height !== size.height) {
    throw new HttpError(400, 'Mask size changed while the editor was open')
  }

  const data = await encodePng({
    data: composeRgba({ source: original, alpha: mask }),
    width: size.width,
    height: size.height,
  })

  const maskPng = await encodeMaskPng({ mask, width: size.width, height: size.height })
  const file = await writeRunTempFile({ recordId, ext: 'png', data })
  const maskFile = await writeRunTempFile({ recordId, ext: 'png', data: maskPng })

  return [
    {
      file,
      kind: 'image',
      width: size.width,
      height: size.height,
      hasAlpha: true,
      masks: [maskFile],
      label: TOOL_CATALOG.mask.label,
    },
  ]
}

export interface RunMaskApplyParams {
  id: string
  signal?: AbortSignal
}
