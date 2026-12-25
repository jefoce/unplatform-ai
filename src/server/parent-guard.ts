import 'server-only'

import type { z } from 'zod'

import { jsonError, zodError } from './http'
import { readJsonBody } from './request-guard'
import { desktopMode, parentSecretMatches } from './session'

interface ParentJsonRouteParams<T> {
  request: Request
  schema: z.ZodType<T>
  apply: (body: T) => void | Promise<void>
}

/**
 * Checks the desktop parent guards, applies the JSON body and answers 204.
 */
export async function parentJsonRoute<T>(params: ParentJsonRouteParams<T>): Promise<Response> {
  const { request, schema, apply } = params

  if (!desktopMode()) {
    return jsonError({ status: 404, error: 'Not found' })
  }

  if (!parentSecretMatches(request.headers.get('x-unplatform-ai-parent'))) {
    return jsonError({ status: 403, error: 'Forbidden' })
  }

  const body = schema.safeParse(await readJsonBody(request))

  if (!body.success) {
    return zodError(body.error)
  }

  await apply(body.data)

  return new Response(null, { status: 204 })
}
