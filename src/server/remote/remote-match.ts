import 'server-only'

import { isNil } from 'lodash-es'

import type { UploadRemote } from '@/core/schemas/upload-item'

import type { FileHash } from '../storage/hash'
import type { ObjectInfo } from '../storage/types'

interface FreshObjectParams {
  head: ObjectInfo | null
  cutoff: number
  check: (head: ObjectInfo) => boolean
}

export function freshHead(params: FreshObjectParams): ObjectInfo | null {
  const { head, cutoff, check } = params

  if (isNil(head)) {
    return null
  }

  if (head.lastModified < cutoff || !check(head)) {
    return null
  }

  return head
}

interface RemoteHead {
  size: number
  serverSha256: string | null
}

interface SameObjectParams {
  head: RemoteHead
  sha: string | null
  size: number
}

export function sameObject(params: SameObjectParams): boolean {
  const { head, sha, size } = params

  if (head.size !== size) {
    return false
  }

  if (isNil(head.serverSha256)) {
    return isNil(sha)
  }

  return head.serverSha256 === sha
}

interface SameDigestParams {
  head: RemoteHead
  digest: FileHash
  prev?: UploadRemote
}

export function sameDigest(params: SameDigestParams): boolean {
  const { head, digest, prev } = params

  if (head.size !== digest.size) {
    return false
  }

  if (isNil(head.serverSha256)) {
    return true
  }

  if (head.serverSha256 === digest.sha256Base64) {
    return true
  }

  return prev?.sha256 === digest.sha256Hex && head.serverSha256 === prev.serverSha256
}
