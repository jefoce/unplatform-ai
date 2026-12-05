import 'server-only'

import { isNil } from 'lodash-es'
import type { ZodType } from 'zod'

import type { ExportEntry } from '@/core/api/export'
import type { BatchSkip } from '@/core/api/video'
import { exportDir } from '@/server/fs/export-files'
import { errorResponse, jsonError, jsonResponse, zodError } from '@/server/http'
import { readJsonBody } from '@/server/request-guard'
import { consumeExportFolder } from '@/server/services/export-tokens'
import { desktopMode, isDesktopMode } from '@/server/session'

interface ExportBody {
  dir: string
}

interface ExportPathBody {
  path: string
}

interface ExportBatchParams<Body extends ExportBody, Item> {
  request: Request
  schema: ZodType<Body>
  items: (body: Body) => Item[]
  exportEntry: (item: Item, dir: string) => Promise<ExportEntry>
}

interface ExportOneParams<Body extends ExportPathBody> {
  request: Request
  schema: ZodType<Body>
  exportEntry: (body: Body) => Promise<ExportEntry | null>
}

function isDesktopExport(): boolean {
  return desktopMode() && isDesktopMode()
}

/**
 * Desktop-only export: desktop gate, folder grant and the shared saved/skipped loop.
 */
export async function runExportBatch<Body extends ExportBody, Item>(
  params: ExportBatchParams<Body, Item>,
): Promise<Response> {
  const { request, schema, items, exportEntry } = params

  try {
    if (!isDesktopExport()) {
      return jsonError({ status: 404, error: 'Not found' })
    }

    const body = schema.safeParse(await readJsonBody(request))

    if (!body.success) {
      return zodError(body.error)
    }

    const { dir } = body.data
    const folder = await exportDir(dir)

    if (isNil(folder)) {
      return jsonError({ status: 400, error: 'Folder must be a real directory' })
    }

    if (!consumeExportFolder(dir)) {
      return jsonError({ status: 403, error: 'Forbidden' })
    }

    const saved: string[] = []
    const skipped: BatchSkip[] = []
    const duplicates: string[] = []

    for (const item of items(body.data)) {
      const entry = await exportEntry(item, folder)

      if ('saved' in entry) {
        saved.push(entry.saved)
      } else if ('duplicate' in entry) {
        duplicates.push(entry.duplicate)
      } else {
        skipped.push(entry.skip)
      }
    }

    return jsonResponse({ saved, skipped, duplicates })
  } catch (error) {
    return errorResponse(error)
  }
}

/**
 * Desktop-only single export: desktop gate, body parse and one file entry.
 */
export async function runExportOne<Body extends ExportPathBody>(
  params: ExportOneParams<Body>,
): Promise<Response> {
  const { request, schema, exportEntry } = params

  try {
    if (!isDesktopExport()) {
      return jsonError({ status: 404, error: 'Not found' })
    }

    const body = schema.safeParse(await readJsonBody(request))

    if (!body.success) {
      return zodError(body.error)
    }

    const entry = await exportEntry(body.data)

    if (isNil(entry)) {
      return jsonError({ status: 403, error: 'Forbidden' })
    }

    if ('saved' in entry) {
      return jsonResponse({ path: entry.saved }, { status: 201 })
    }

    if ('duplicate' in entry) {
      return jsonResponse({ path: entry.duplicate }, { status: 201 })
    }

    return jsonError({ status: 400, error: entry.skip.reason })
  } catch (error) {
    return errorResponse(error)
  }
}
