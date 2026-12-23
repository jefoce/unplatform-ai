import 'server-only'

import { isNil } from 'lodash-es'

import { MAX_JSON_BODY_BYTES } from '@/core/constants'

import { BodyTooLargeError, readCappedBody } from '../../media/read-capped-body'
import { protocolError } from './errors'

/**
 * Reads a custom JSON body under the byte cap.
 * Null on a parse failure.
 */
export async function readCustomJson(
  res: Response,
  maxBytes: number = MAX_JSON_BODY_BYTES,
): Promise<unknown> {
  const declared = res.headers.get('content-length')

  if (!isNil(declared) && Number(declared) > maxBytes) {
    await res.body?.cancel()

    throw protocolError('Response body is larger than the limit')
  }

  try {
    const body = await readCappedBody(res, maxBytes)

    return JSON.parse(body.toString('utf8')) as unknown
  } catch (error) {
    if (error instanceof BodyTooLargeError) {
      throw protocolError('Response body is larger than the limit')
    }

    return null
  }
}
