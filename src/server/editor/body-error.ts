import 'server-only'

import type { ZodError } from 'zod'

import { jsonError, zodError } from '../http'

/** Like `zodError`, but a limit of the editor is told in its own words, because the page shows it. */
export function editorBodyError(error: ZodError): Response {
  const limit = error.issues.find((issue) => {
    return issue.code === 'custom'
  })

  if (limit) {
    return jsonError({ status: 400, error: limit.message })
  }

  return zodError(error)
}
